#![no_std]
//! Ultron — a continuous Long/Short market on 8 football clubs, on Stellar (Protocol 30).
//!
//! - Each club has its own Protocol 30 (CAP-84) muxed "W..." deposit address:
//!   the market contract's C-address + mux id 1..8. `open_position` routes by that id.
//! - Trader collateral (Blend testnet USDC SAC, dripped by the Blend testnet faucet) is supplied to the live Blend
//!   testnet pool while the position is open, and withdrawn (with accrued interest) on close.
//! - Club prices move only through the dual-source match oracle guard: two separate
//!   oracle keys must report the same final score; a conflict pauses the club.
//! - Oracle records are keyed by (match_id, club_id), so one ESPN event shared by two
//!   listed clubs (e.g. MCI vs CHE) settles each club separately.
//! - Winning positions are paid in full on close from net trader losses (house_pnl) plus
//!   the admin-funded house reserve, so a winner who closes before the loser is still paid.
//! - Every write extends the TTL of the instance, code and touched persistent entries.

use soroban_sdk::{
    auth::{ContractContext, InvokerContractAuthEntry, SubContractInvocation},
    contract, contractclient, contracterror, contractevent, contractimpl, contracttype, token,
    vec, Address, Env, IntoVal, Map, MuxedAddress, Symbol, Vec,
};

/// Blend's submit pulls the supplied tokens with token.transfer(market, pool, amount),
/// a sub-invocation that the market (the token owner) must authorize explicitly.
fn authorize_token_pull(env: &Env, token_id: &Address, pool: &Address, amount: i128) {
    let me = env.current_contract_address();
    env.authorize_as_current_contract(vec![
        env,
        InvokerContractAuthEntry::Contract(SubContractInvocation {
            context: ContractContext {
                contract: token_id.clone(),
                fn_name: Symbol::new(env, "transfer"),
                args: (me, pool.clone(), amount).into_val(env),
            },
            sub_invocations: vec![env],
        }),
    ]);
}

pub const NUM_CLUBS: u32 = 8;
pub const MAX_CLUBS_PER_TRADER: u32 = 8;
pub const MAX_LEVERAGE: u32 = 30;
pub const BPS: i128 = 10_000;
pub const BLEND_SCALAR_12: i128 = 1_000_000_000_000;
/// Blend request types (blend-contracts pool RequestType).
pub const BLEND_SUPPLY: u32 = 0;
pub const BLEND_WITHDRAW: u32 = 1;
/// Reports older than this (seconds) are stale.
pub const MAX_REPORT_AGE: u64 = 7 * 24 * 3600;
/// Reports dated more than this far in the future are rejected.
pub const MAX_FUTURE_SKEW: u64 = 300;
/// TTL policy: extend an entry to TTL_EXTEND_TO ledgers once its TTL is below
/// TTL_THRESHOLD. ~17,280 ledgers/day, so 535,680 is ~31 days and 267,840 ~15.5 days.
pub const TTL_THRESHOLD: u32 = 267_840;
pub const TTL_EXTEND_TO: u32 = 535_680;
/// Bound on scheduled pre-match odds (bps).
pub const MAX_ODDS_BPS: i128 = 5_000;

// ---------------------------------------------------------------- Blend pool interface
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Request {
    pub address: Address,
    pub amount: i128,
    pub request_type: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Positions {
    pub collateral: Map<u32, i128>,
    pub liabilities: Map<u32, i128>,
    pub supply: Map<u32, i128>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ReserveConfig {
    pub c_factor: u32,
    pub decimals: u32,
    pub enabled: bool,
    pub index: u32,
    pub l_factor: u32,
    pub max_util: u32,
    pub r_base: u32,
    pub r_one: u32,
    pub r_three: u32,
    pub r_two: u32,
    pub reactivity: u32,
    pub supply_cap: i128,
    pub util: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ReserveData {
    pub b_rate: i128,
    pub b_supply: i128,
    pub backstop_credit: i128,
    pub d_rate: i128,
    pub d_supply: i128,
    pub ir_mod: i128,
    pub last_time: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Reserve {
    pub asset: Address,
    pub config: ReserveConfig,
    pub data: ReserveData,
    pub scalar: i128,
}

#[contractclient(name = "BlendPoolClient")]
pub trait BlendPool {
    fn submit(
        env: Env,
        from: Address,
        spender: Address,
        to: Address,
        requests: Vec<Request>,
    ) -> Positions;
    fn get_positions(env: Env, address: Address) -> Positions;
    fn get_reserve(env: Env, asset: Address) -> Reserve;
}

// ---------------------------------------------------------------- Ultron types
#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Side {
    Long = 0,
    Short = 1,
}

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    AlreadyInitialized = 1,
    NotInitialized = 2,
    /// The order's expected price is more than max_slippage_bps away from the live price.
    PriceMoved = 3,
    /// Club open interest would exceed max_oi.
    ClubIsFull = 4,
    /// Club or whole market is paused.
    TradingPaused = 5,
    /// Trader already holds open positions in 8 distinct clubs.
    MaxClubsReached = 6,
    /// Muxed address does not belong to this contract or carries no club id.
    InvalidClubAddress = 7,
    UnknownClub = 8,
    InvalidAmount = 9,
    InvalidLeverage = 10,
    PositionNotFound = 11,
    PositionClosed = 12,
    NotOracle = 13,
    StaleReport = 14,
    DuplicateMatch = 15,
    DuplicateReport = 16,
    ConflictingScore = 17,
    InvalidScore = 18,
    SameOracleTwice = 19,
    /// House reserve would go negative.
    InsufficientReserve = 20,
    /// Match is in progress (ledger timestamp >= club.next_kickoff_ts); trading locked until settlement.
    MatchInProgress = 21,
    /// schedule_match odds are out of range: needs match_id != 0, win_bps in 1..=5000,
    /// lose_bps in -5000..=-1, draw_bps in -5000..=5000.
    InvalidOdds = 22,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Club {
    pub id: u32,
    pub ticker: soroban_sdk::Symbol,
    /// Price scaled by 1e7.
    pub price: i128,
    /// Sum of (collateral * leverage) over open positions, in collateral stroops.
    pub open_interest: i128,
    pub max_oi: i128,
    pub paused: bool,
    pub matches_settled: u32,
    /// Unix timestamp (seconds) when the next match kicks off; 0 means no active lock.
    pub next_kickoff_ts: u64,
    /// ESPN event id of the scheduled next match; 0 means the lock is not bound to a match id
    /// (legacy `set_next_kickoff`), so any settlement of this club clears it.
    pub next_match_id: u64,
    /// Pre-match price move (bps) stored by `schedule_match` for a win / draw / loss.
    /// All zero means no scheduled odds: settlement falls back to the goal-margin formula.
    pub next_win_bps: i128,
    pub next_draw_bps: i128,
    pub next_lose_bps: i128,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Position {
    pub id: u64,
    pub trader: Address,
    pub club_id: u32,
    pub side: Side,
    pub collateral: i128,
    pub leverage_x: u32,
    pub entry_price: i128,
    /// Blend bTokens minted for this position's margin.
    pub b_tokens: i128,
    pub opened_at: u64,
    pub open: bool,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct CloseResult {
    pub position_id: u64,
    pub exit_price: i128,
    /// Margin withdrawn from Blend (collateral + Blend interest).
    pub withdrawn_from_blend: i128,
    pub blend_yield: i128,
    pub pnl: i128,
    pub payout: i128,
}

/// Outcome of an oracle submission. A conflict is returned (not raised as an error)
/// so the club pause it triggers is committed instead of rolled back.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum OracleOutcome {
    /// First oracle's report stored; waiting for the second oracle.
    Pending = 0,
    /// Both oracles agreed; price updated and settlement recorded.
    Settled = 1,
    /// Oracles disagreed; club paused, price unchanged.
    ConflictPaused = 2,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct OracleReport {
    pub oracle: Address,
    pub club_id: u32,
    pub goals_for: u32,
    pub goals_against: u32,
    pub timestamp: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Settlement {
    pub match_id: u64,
    pub club_id: u32,
    pub goals_for: u32,
    pub goals_against: u32,
    pub old_price: i128,
    pub new_price: i128,
    pub settled_at: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Config {
    pub admin: Address,
    pub collateral: Address,
    pub blend_pool: Address,
    pub oracle_a: Address,
    pub oracle_b: Address,
    pub paused: bool,
    pub next_position_id: u64,
    /// Net trader losses kept by the market; pays winning positions.
    pub house_pnl: i128,
    /// Admin-funded reserve that also pays winning positions (covers winners who
    /// close before the losing side has closed).
    pub house_reserve: i128,
}

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    Config,
    Club(u32),
    Position(u64),
    TraderPositions(Address),
    /// Oracle records keyed by (match_id, club_id).
    Pending(u64, u32),
    Settled(u64, u32),
    Conflict(u64, u32),
}

// ---------------------------------------------------------------- events
#[contractevent]
pub struct PositionOpened {
    #[topic]
    pub trader: Address,
    #[topic]
    pub club_id: u32,
    pub position_id: u64,
    pub side: Side,
    pub collateral: i128,
    pub leverage_x: u32,
    pub entry_price: i128,
    pub blend_b_tokens: i128,
}

#[contractevent]
pub struct PositionClosed {
    #[topic]
    pub trader: Address,
    #[topic]
    pub club_id: u32,
    pub position_id: u64,
    pub exit_price: i128,
    pub withdrawn_from_blend: i128,
    pub pnl: i128,
    pub payout: i128,
}

#[contractevent]
pub struct MatchSettled {
    #[topic]
    pub club_id: u32,
    #[topic]
    pub match_id: u64,
    pub goals_for: u32,
    pub goals_against: u32,
    pub old_price: i128,
    pub new_price: i128,
}

#[contractevent]
pub struct OracleConflict {
    #[topic]
    pub club_id: u32,
    #[topic]
    pub match_id: u64,
    pub a_goals_for: u32,
    pub a_goals_against: u32,
    pub b_goals_for: u32,
    pub b_goals_against: u32,
}

#[contractevent]
pub struct ReserveFunded {
    #[topic]
    pub from: Address,
    pub amount: i128,
    pub house_reserve: i128,
}

#[contractevent]
pub struct KickoffScheduled {
    #[topic]
    pub club_id: u32,
    pub next_kickoff_ts: u64,
}

#[contractevent]
pub struct ReportAccepted {
    #[topic]
    pub club_id: u32,
    #[topic]
    pub match_id: u64,
    pub oracle: Address,
}

// ---------------------------------------------------------------- helpers
/// Extend the contract instance and code TTL (also covers Config, stored in the instance).
fn bump_instance(env: &Env) {
    env.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
}

/// Extend a persistent entry's TTL if it exists.
fn bump(env: &Env, key: &DataKey) {
    if env.storage().persistent().has(key) {
        env.storage().persistent().extend_ttl(key, TTL_THRESHOLD, TTL_EXTEND_TO);
    }
}

fn config(env: &Env) -> Result<Config, Error> {
    env.storage()
        .instance()
        .get(&DataKey::Config)
        .ok_or(Error::NotInitialized)
}

fn save_config(env: &Env, c: &Config) {
    env.storage().instance().set(&DataKey::Config, c);
}

fn club(env: &Env, id: u32) -> Result<Club, Error> {
    if id < 1 || id > NUM_CLUBS {
        return Err(Error::UnknownClub);
    }
    env.storage()
        .persistent()
        .get(&DataKey::Club(id))
        .ok_or(Error::UnknownClub)
}

fn save_club(env: &Env, c: &Club) {
    env.storage().persistent().set(&DataKey::Club(c.id), c);
}

fn trader_positions(env: &Env, t: &Address) -> Vec<u64> {
    env.storage()
        .persistent()
        .get(&DataKey::TraderPositions(t.clone()))
        .unwrap_or(Vec::new(env))
}

fn abs(x: i128) -> i128 {
    if x < 0 {
        -x
    } else {
        x
    }
}

#[contract]
pub struct UltronMarket;

#[contractimpl]
impl UltronMarket {
    /// Sets up the market with the 8 clubs at their starting prices (scaled 1e7).
    pub fn initialize(
        env: Env,
        admin: Address,
        collateral: Address,
        blend_pool: Address,
        oracle_a: Address,
        oracle_b: Address,
        max_oi: i128,
    ) -> Result<(), Error> {
        if env.storage().instance().has(&DataKey::Config) {
            return Err(Error::AlreadyInitialized);
        }
        admin.require_auth();
        if oracle_a == oracle_b {
            return Err(Error::SameOracleTwice);
        }
        let tickers = [
            "ARS", "LIV", "MCI", "CHE", "RMA", "BAR", "BAY", "PSG",
        ];
        // 362.35, 129.33, 191.74, 74.49, 268.73, 297.98, 212.05, 355.95 (x 1e7)
        let prices: [i128; 8] = [
            3_623_500_000,
            1_293_300_000,
            1_917_400_000,
            744_900_000,
            2_687_300_000,
            2_979_800_000,
            2_120_500_000,
            3_559_500_000,
        ];
        for i in 0..8usize {
            save_club(
                &env,
                &Club {
                    id: (i as u32) + 1,
                    ticker: soroban_sdk::Symbol::new(&env, tickers[i]),
                    price: prices[i],
                    open_interest: 0,
                    max_oi,
                    paused: false,
                    matches_settled: 0,
                    next_kickoff_ts: 0,
                    next_match_id: 0,
                    next_win_bps: 0,
                    next_draw_bps: 0,
                    next_lose_bps: 0,
                },
            );
        }
        save_config(
            &env,
            &Config {
                admin,
                collateral,
                blend_pool,
                oracle_a,
                oracle_b,
                paused: false,
                next_position_id: 1,
                house_pnl: 0,
                house_reserve: 0,
            },
        );
        bump_instance(&env);
        for i in 1..=NUM_CLUBS {
            bump(&env, &DataKey::Club(i));
        }
        Ok(())
    }

    /// Adds collateral (USDC) to the house reserve, which pays winning positions on close.
    /// Anyone may fund it; the funds stay in the market.
    pub fn fund_reserve(env: Env, from: Address, amount: i128) -> Result<i128, Error> {
        from.require_auth();
        let mut cfg = config(&env)?;
        if amount <= 0 {
            return Err(Error::InvalidAmount);
        }
        token::Client::new(&env, &cfg.collateral).transfer(&from, env.current_contract_address(), &amount);
        cfg.house_reserve += amount;
        save_config(&env, &cfg);
        bump_instance(&env);
        ReserveFunded { from, amount, house_reserve: cfg.house_reserve }.publish(&env);
        Ok(cfg.house_reserve)
    }

    /// Admin withdraws unused house reserve.
    pub fn withdraw_reserve(env: Env, to: Address, amount: i128) -> Result<i128, Error> {
        let mut cfg = config(&env)?;
        cfg.admin.require_auth();
        if amount <= 0 {
            return Err(Error::InvalidAmount);
        }
        if amount > cfg.house_reserve {
            return Err(Error::InsufficientReserve);
        }
        token::Client::new(&env, &cfg.collateral).transfer(&env.current_contract_address(), &to, &amount);
        cfg.house_reserve -= amount;
        save_config(&env, &cfg);
        bump_instance(&env);
        Ok(cfg.house_reserve)
    }

    /// Opens a Long or Short on the club named by the muxed W... address id (1..8).
    pub fn open_position(
        env: Env,
        trader: Address,
        club_muxed: MuxedAddress,
        side: Side,
        collateral: i128,
        leverage_x: u32,
        expected_price: i128,
        max_slippage_bps: u32,
    ) -> Result<u64, Error> {
        trader.require_auth();
        let cfg = config(&env)?;

        // Protocol 30 CAP-84 routing: the W address must be this contract + a club id.
        if club_muxed.address() != env.current_contract_address() {
            return Err(Error::InvalidClubAddress);
        }
        let club_id = match club_muxed.id() {
            Some(id) if id >= 1 && id <= NUM_CLUBS as u64 => id as u32,
            _ => return Err(Error::InvalidClubAddress),
        };
        let mut c = club(&env, club_id)?;

        if collateral <= 0 || expected_price <= 0 {
            return Err(Error::InvalidAmount);
        }
        if leverage_x < 1 || leverage_x > MAX_LEVERAGE {
            return Err(Error::InvalidLeverage);
        }

        // Guard 3: TradingPaused
        if cfg.paused || c.paused {
            return Err(Error::TradingPaused);
        }
        // Guard 5: MatchInProgress (kickoff lock until dual-oracle settlement)
        if c.next_kickoff_ts > 0 && env.ledger().timestamp() >= c.next_kickoff_ts {
            return Err(Error::MatchInProgress);
        }
        // Guard 1: PriceMoved
        if abs(c.price - expected_price) * BPS > expected_price * (max_slippage_bps as i128) {
            return Err(Error::PriceMoved);
        }
        // Guard 2: ClubIsFull
        let notional = collateral * (leverage_x as i128);
        if c.open_interest + notional > c.max_oi {
            return Err(Error::ClubIsFull);
        }
        // Guard 4: MaxClubsReached counts DISTINCT clubs with open positions, so any
        // number of extra positions in a club the trader is already in is allowed.
        // There are 8 clubs, so this guard cannot trigger while all 8 are listed; it is
        // a cap for a future market with more than 8 clubs.
        let ids = trader_positions(&env, &trader);
        let mut distinct: Vec<u32> = Vec::new(&env);
        for pid in ids.iter() {
            let p: Position = env.storage().persistent().get(&DataKey::Position(pid)).unwrap();
            if p.open && !distinct.contains(p.club_id) {
                distinct.push_back(p.club_id);
            }
        }
        if !distinct.contains(club_id) && distinct.len() >= MAX_CLUBS_PER_TRADER {
            return Err(Error::MaxClubsReached);
        }

        let me = env.current_contract_address();
        // Take collateral.
        token::Client::new(&env, &cfg.collateral).transfer(&trader, &me, &collateral);

        // Park idle margin in Blend (Supply, request_type 0).
        let pool = BlendPoolClient::new(&env, &cfg.blend_pool);
        let reserve_index = pool.get_reserve(&cfg.collateral).config.index;
        let before = pool
            .get_positions(&me)
            .supply
            .get(reserve_index)
            .unwrap_or(0);
        let req = Request {
            address: cfg.collateral.clone(),
            amount: collateral,
            request_type: BLEND_SUPPLY,
        };
        authorize_token_pull(&env, &cfg.collateral, &cfg.blend_pool, collateral);
        let after_pos = pool.submit(&me, &me, &me, &vec![&env, req]);
        let after = after_pos.supply.get(reserve_index).unwrap_or(0);
        let b_tokens = after - before;

        let id = cfg.next_position_id;
        let mut cfg = cfg;
        cfg.next_position_id += 1;
        save_config(&env, &cfg);

        let p = Position {
            id,
            trader: trader.clone(),
            club_id,
            side,
            collateral,
            leverage_x,
            entry_price: c.price,
            b_tokens,
            opened_at: env.ledger().timestamp(),
            open: true,
        };
        env.storage().persistent().set(&DataKey::Position(id), &p);
        let mut ids = ids;
        ids.push_back(id);
        env.storage()
            .persistent()
            .set(&DataKey::TraderPositions(trader.clone()), &ids);

        c.open_interest += notional;
        save_club(&env, &c);

        bump_instance(&env);
        bump(&env, &DataKey::Club(club_id));
        bump(&env, &DataKey::Position(id));
        bump(&env, &DataKey::TraderPositions(trader.clone()));

        PositionOpened {
            trader,
            club_id,
            position_id: id,
            side,
            collateral,
            leverage_x,
            entry_price: c.price,
            blend_b_tokens: b_tokens,
        }
        .publish(&env);
        Ok(id)
    }

    /// Closes a position: withdraws its margin (+ Blend interest) from Blend and pays out.
    pub fn close_position(env: Env, trader: Address, position_id: u64) -> Result<CloseResult, Error> {
        trader.require_auth();
        let mut cfg = config(&env)?;
        let mut p: Position = env
            .storage()
            .persistent()
            .get(&DataKey::Position(position_id))
            .ok_or(Error::PositionNotFound)?;
        if p.trader != trader {
            return Err(Error::PositionNotFound);
        }
        if !p.open {
            return Err(Error::PositionClosed);
        }
        let mut c = club(&env, p.club_id)?;
        if c.next_kickoff_ts > 0 && env.ledger().timestamp() >= c.next_kickoff_ts {
            return Err(Error::MatchInProgress);
        }
        let me = env.current_contract_address();
        let tok = token::Client::new(&env, &cfg.collateral);
        let pool = BlendPoolClient::new(&env, &cfg.blend_pool);

        // Underlying value of this position's bTokens at the current b_rate.
        let reserve = pool.get_reserve(&cfg.collateral);
        let value = p.b_tokens * reserve.data.b_rate / BLEND_SCALAR_12;
        let bal_before = tok.balance(&me);
        if value > 0 {
            let req = Request {
                address: cfg.collateral.clone(),
                amount: value,
                request_type: BLEND_WITHDRAW,
            };
            pool.submit(&me, &me, &me, &vec![&env, req]);
        }
        let withdrawn = tok.balance(&me) - bal_before;
        let blend_yield = withdrawn - p.collateral;

        // PnL = collateral * leverage * price move, signed by side.
        let diff = c.price - p.entry_price;
        let mut pnl = p.collateral * (p.leverage_x as i128) * diff / p.entry_price;
        if p.side == Side::Short {
            pnl = -pnl;
        }
        // Symmetric cap: neither loss nor profit can exceed the margin (±100%).
        // Without the profit cap, a Long + Short straddle at high leverage is risk-free:
        // the winning leg gains collateral * leverage * move while the losing leg loses at most
        // its collateral, and the difference is drained from the house reserve.
        if pnl < -p.collateral {
            pnl = -p.collateral;
        }
        if pnl > p.collateral {
            pnl = p.collateral;
        }
        // Profit is paid from net trader losses (house_pnl) plus the house reserve,
        // and never more than the contract holds beyond this margin. A winner who
        // closes before the losing side is paid from the reserve; the loser's loss
        // later refills house_pnl (and the reserve first, if it was drawn down).
        if pnl > 0 {
            let mut cap = tok.balance(&me) - withdrawn;
            let funds = cfg.house_pnl + cfg.house_reserve;
            if funds < cap {
                cap = funds;
            }
            if cap < 0 {
                cap = 0;
            }
            if pnl > cap {
                pnl = cap;
            }
            if pnl > cfg.house_pnl {
                let from_reserve = pnl - cfg.house_pnl.max(0);
                cfg.house_reserve -= from_reserve;
                cfg.house_pnl = 0;
            } else {
                cfg.house_pnl -= pnl;
            }
        } else {
            cfg.house_pnl -= pnl;
        }
        let payout = withdrawn + pnl;
        if payout > 0 {
            tok.transfer(&me, &trader, &payout);
        }
        save_config(&env, &cfg);

        p.open = false;
        env.storage().persistent().set(&DataKey::Position(position_id), &p);
        c.open_interest -= p.collateral * (p.leverage_x as i128);
        if c.open_interest < 0 {
            c.open_interest = 0;
        }
        save_club(&env, &c);

        bump_instance(&env);
        bump(&env, &DataKey::Position(position_id));
        bump(&env, &DataKey::Club(p.club_id));
        bump(&env, &DataKey::TraderPositions(trader.clone()));

        PositionClosed {
            trader,
            club_id: p.club_id,
            position_id,
            exit_price: c.price,
            withdrawn_from_blend: withdrawn,
            pnl,
            payout,
        }
        .publish(&env);

        Ok(CloseResult {
            position_id,
            exit_price: c.price,
            withdrawn_from_blend: withdrawn,
            blend_yield,
            pnl,
            payout,
        })
    }

    /// Dual-source match oracle guard. Each of the two oracles calls this with the
    /// final score. The price moves only when both agree.
    pub fn submit_match_result(
        env: Env,
        oracle: Address,
        match_id: u64,
        club_id: u32,
        goals_for: u32,
        goals_against: u32,
        timestamp: u64,
    ) -> Result<OracleOutcome, Error> {
        oracle.require_auth();
        let cfg = config(&env)?;
        if oracle != cfg.oracle_a && oracle != cfg.oracle_b {
            return Err(Error::NotOracle);
        }
        let mut c = club(&env, club_id)?;
        if goals_for > 30 || goals_against > 30 {
            return Err(Error::InvalidScore);
        }
        let now = env.ledger().timestamp();
        if timestamp > now + MAX_FUTURE_SKEW || now > timestamp + MAX_REPORT_AGE {
            return Err(Error::StaleReport);
        }
        let settled_key = DataKey::Settled(match_id, club_id);
        let conflict_key = DataKey::Conflict(match_id, club_id);
        let pending_key = DataKey::Pending(match_id, club_id);
        if env.storage().persistent().has(&settled_key) {
            return Err(Error::DuplicateMatch);
        }
        if env.storage().persistent().has(&conflict_key) {
            return Err(Error::ConflictingScore);
        }

        let report = OracleReport {
            oracle: oracle.clone(),
            club_id,
            goals_for,
            goals_against,
            timestamp,
        };
        let pending: Option<OracleReport> = env.storage().persistent().get(&pending_key);
        match pending {
            None => {
                env.storage().persistent().set(&pending_key, &report);
                bump_instance(&env);
                bump(&env, &pending_key);
                bump(&env, &DataKey::Club(club_id));
                ReportAccepted { club_id, match_id, oracle }.publish(&env);
                Ok(OracleOutcome::Pending)
            }
            Some(first) => {
                if first.oracle == oracle {
                    return Err(Error::DuplicateReport);
                }
                if first.goals_for != goals_for
                    || first.goals_against != goals_against
                {
                    // Conflict: pause the club so nobody trades on a price that can't be trusted.
                    c.paused = true;
                    save_club(&env, &c);
                    env.storage().persistent().set(&conflict_key, &(first.clone(), report.clone()));
                    env.storage().persistent().remove(&pending_key);
                    bump_instance(&env);
                    bump(&env, &conflict_key);
                    bump(&env, &DataKey::Club(club_id));
                    OracleConflict {
                        club_id,
                        match_id,
                        a_goals_for: first.goals_for,
                        a_goals_against: first.goals_against,
                        b_goals_for: goals_for,
                        b_goals_against: goals_against,
                    }
                    .publish(&env);
                    return Ok(OracleOutcome::ConflictPaused);
                }
                // Both oracles agree: deterministic price update.
                let gf = goals_for as i128;
                let ga = goals_against as i128;
                // The scheduled match pays exactly the pre-match odds stored by schedule_match.
                let scheduled = c.next_match_id != 0
                    && match_id == c.next_match_id
                    && c.next_win_bps > 0
                    && c.next_lose_bps < 0;
                let change_bps: i128 = if scheduled {
                    if gf > ga {
                        c.next_win_bps
                    } else if gf == ga {
                        c.next_draw_bps
                    } else {
                        c.next_lose_bps
                    }
                } else if gf > ga {
                    // Fallback for unscheduled / historical matches:
                    // Win: +4% +1% per extra goal of margin. Draw: -1%. Loss: -4% -1% per extra goal.
                    400 + 100 * (gf - ga - 1)
                } else if gf == ga {
                    -100
                } else {
                    -(400 + 100 * (ga - gf - 1))
                };
                let old_price = c.price;
                let mut new_price = old_price * (BPS + change_bps) / BPS;
                if new_price < 1 {
                    new_price = 1;
                }
                c.price = new_price;
                c.matches_settled += 1;
                // Only the scheduled match (or any match, when the lock is not bound to a match id)
                // unlocks trading. A late settlement of an older match must not reopen a club
                // whose newer scheduled match is live.
                if c.next_match_id == 0 || match_id == c.next_match_id {
                    c.next_kickoff_ts = 0;
                    c.next_match_id = 0;
                    c.next_win_bps = 0;
                    c.next_draw_bps = 0;
                    c.next_lose_bps = 0;
                }
                save_club(&env, &c);
                let s = Settlement {
                    match_id,
                    club_id,
                    goals_for,
                    goals_against,
                    old_price,
                    new_price,
                    settled_at: now,
                };
                env.storage().persistent().set(&settled_key, &s);
                env.storage().persistent().remove(&pending_key);
                bump_instance(&env);
                bump(&env, &settled_key);
                bump(&env, &DataKey::Club(club_id));
                MatchSettled {
                    club_id,
                    match_id,
                    goals_for,
                    goals_against,
                    old_price,
                    new_price,
                }
                .publish(&env);
                let _ = s;
                Ok(OracleOutcome::Settled)
            }
        }
    }

    // ---------------- admin ----------------
    pub fn set_paused(env: Env, club_id: u32, paused: bool) -> Result<(), Error> {
        let cfg = config(&env)?;
        cfg.admin.require_auth();
        if club_id == 0 {
            let mut cfg = cfg;
            cfg.paused = paused;
            save_config(&env, &cfg);
        } else {
            let mut c = club(&env, club_id)?;
            c.paused = paused;
            save_club(&env, &c);
            bump(&env, &DataKey::Club(club_id));
        }
        bump_instance(&env);
        Ok(())
    }

    /// Schedules (or clears with 0) the next match kickoff timestamp for a club.
    /// Once ledger timestamp >= next_kickoff_ts, opens and closes reject with MatchInProgress
    /// until 2-of-2 oracle consensus settles the match and resets next_kickoff_ts to 0.
    /// Does not bind the lock to a match id or store odds: it clears next_match_id and the
    /// scheduled odds, so any settlement unlocks the club and the goal-margin formula applies.
    /// Use `schedule_match` to bind the lock to a match id and store pre-match odds.
    pub fn set_next_kickoff(env: Env, club_id: u32, kickoff_ts: u64) -> Result<(), Error> {
        let cfg = config(&env)?;
        cfg.admin.require_auth();
        let mut c = club(&env, club_id)?;
        c.next_kickoff_ts = kickoff_ts;
        c.next_match_id = 0;
        c.next_win_bps = 0;
        c.next_draw_bps = 0;
        c.next_lose_bps = 0;
        save_club(&env, &c);
        bump_instance(&env);
        bump(&env, &DataKey::Club(club_id));
        KickoffScheduled { club_id, next_kickoff_ts: kickoff_ts }.publish(&env);
        Ok(())
    }

    /// Schedules the next match for a club with its id, kickoff and pre-match odds (bps).
    /// kickoff_ts = 0 clears the schedule (match id and odds too).
    /// Odds: win_bps in 1..=5000, lose_bps in -5000..=-1, draw_bps in -5000..=5000.
    /// When both oracles settle `match_id`, the price moves by win/draw/lose bps for that result,
    /// and only that match id clears the kickoff lock.
    pub fn schedule_match(
        env: Env,
        club_id: u32,
        match_id: u64,
        kickoff_ts: u64,
        win_bps: i128,
        draw_bps: i128,
        lose_bps: i128,
    ) -> Result<(), Error> {
        let cfg = config(&env)?;
        cfg.admin.require_auth();
        let mut c = club(&env, club_id)?;
        if kickoff_ts == 0 {
            c.next_kickoff_ts = 0;
            c.next_match_id = 0;
            c.next_win_bps = 0;
            c.next_draw_bps = 0;
            c.next_lose_bps = 0;
        } else {
            if match_id == 0
                || win_bps <= 0
                || win_bps > MAX_ODDS_BPS
                || lose_bps >= 0
                || lose_bps < -MAX_ODDS_BPS
                || draw_bps < -MAX_ODDS_BPS
                || draw_bps > MAX_ODDS_BPS
            {
                return Err(Error::InvalidOdds);
            }
            c.next_kickoff_ts = kickoff_ts;
            c.next_match_id = match_id;
            c.next_win_bps = win_bps;
            c.next_draw_bps = draw_bps;
            c.next_lose_bps = lose_bps;
        }
        save_club(&env, &c);
        bump_instance(&env);
        bump(&env, &DataKey::Club(club_id));
        KickoffScheduled { club_id, next_kickoff_ts: kickoff_ts }.publish(&env);
        Ok(())
    }

    pub fn set_max_oi(env: Env, club_id: u32, max_oi: i128) -> Result<(), Error> {
        let cfg = config(&env)?;
        cfg.admin.require_auth();
        let mut c = club(&env, club_id)?;
        c.max_oi = max_oi;
        save_club(&env, &c);
        bump_instance(&env);
        bump(&env, &DataKey::Club(club_id));
        Ok(())
    }

    // ---------------- views ----------------
    pub fn get_club(env: Env, club_id: u32) -> Result<Club, Error> {
        club(&env, club_id)
    }
    pub fn get_clubs(env: Env) -> Vec<Club> {
        let mut v = Vec::new(&env);
        for i in 1..=NUM_CLUBS {
            if let Ok(c) = club(&env, i) {
                v.push_back(c);
            }
        }
        v
    }
    pub fn get_position(env: Env, position_id: u64) -> Option<Position> {
        env.storage().persistent().get(&DataKey::Position(position_id))
    }
    pub fn get_trader_positions(env: Env, trader: Address) -> Vec<u64> {
        trader_positions(&env, &trader)
    }
    pub fn get_config(env: Env) -> Result<Config, Error> {
        config(&env)
    }
    pub fn get_settlement(env: Env, match_id: u64, club_id: u32) -> Option<Settlement> {
        env.storage().persistent().get(&DataKey::Settled(match_id, club_id))
    }
    pub fn get_pending(env: Env, match_id: u64, club_id: u32) -> Option<OracleReport> {
        env.storage().persistent().get(&DataKey::Pending(match_id, club_id))
    }
    /// Both oracle reports recorded for a conflicting (match_id, club_id), if any.
    pub fn get_conflict(env: Env, match_id: u64, club_id: u32) -> Option<(OracleReport, OracleReport)> {
        env.storage().persistent().get(&DataKey::Conflict(match_id, club_id))
    }
    /// Blend bTokens the market holds for the collateral reserve.
    pub fn blend_supply_btokens(env: Env) -> Result<i128, Error> {
        let cfg = config(&env)?;
        let pool = BlendPoolClient::new(&env, &cfg.blend_pool);
        let idx = pool.get_reserve(&cfg.collateral).config.index;
        Ok(pool.get_positions(&env.current_contract_address()).supply.get(idx).unwrap_or(0))
    }
}

#[cfg(test)]
mod test;
