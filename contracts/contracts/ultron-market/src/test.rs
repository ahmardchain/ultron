extern crate std;
use super::*;
use soroban_sdk::{
    testutils::{Address as _, Ledger},
    token::StellarAssetClient,
    Address, Env, String,
};

// ------------------------------------------------------------ mock Blend pool (bTokens at a settable rate)
#[contracttype]
pub enum MKey {
    Bal(Address),
    Rate,
    Asset,
}

#[contract]
pub struct MockBlend;

#[contractimpl]
impl MockBlend {
    pub fn init(env: Env, asset: Address) {
        env.storage().instance().set(&MKey::Asset, &asset);
        env.storage().instance().set(&MKey::Rate, &BLEND_SCALAR_12);
    }
    pub fn set_rate(env: Env, rate: i128) {
        env.storage().instance().set(&MKey::Rate, &rate);
    }
    pub fn get_reserve(env: Env, asset: Address) -> Reserve {
        let rate: i128 = env.storage().instance().get(&MKey::Rate).unwrap();
        Reserve {
            asset,
            config: ReserveConfig {
                c_factor: 0, decimals: 7, enabled: true, index: 0, l_factor: 0, max_util: 0,
                r_base: 0, r_one: 0, r_three: 0, r_two: 0, reactivity: 0, supply_cap: 0, util: 0,
            },
            data: ReserveData { b_rate: rate, b_supply: 0, backstop_credit: 0, d_rate: 0, d_supply: 0, ir_mod: 0, last_time: 0 },
            scalar: 10_000_000,
        }
    }
    pub fn get_positions(env: Env, address: Address) -> Positions {
        let mut supply = Map::new(&env);
        let b: i128 = env.storage().persistent().get(&MKey::Bal(address)).unwrap_or(0);
        supply.set(0, b);
        Positions { collateral: Map::new(&env), liabilities: Map::new(&env), supply }
    }
    pub fn submit(env: Env, from: Address, spender: Address, to: Address, requests: Vec<Request>) -> Positions {
        from.require_auth();
        let asset: Address = env.storage().instance().get(&MKey::Asset).unwrap();
        let rate: i128 = env.storage().instance().get(&MKey::Rate).unwrap();
        let tok = token::Client::new(&env, &asset);
        let me = env.current_contract_address();
        let mut b: i128 = env.storage().persistent().get(&MKey::Bal(from.clone())).unwrap_or(0);
        for r in requests.iter() {
            if r.request_type == BLEND_SUPPLY {
                tok.transfer(&spender, &me, &r.amount);
                b += r.amount * BLEND_SCALAR_12 / rate;
            } else if r.request_type == BLEND_WITHDRAW {
                let mut out = r.amount;
                let value = b * rate / BLEND_SCALAR_12;
                if out > value { out = value; }
                tok.transfer(&me, &to, &out);
                b -= out * BLEND_SCALAR_12 / rate;
                if b < 0 { b = 0; }
            }
        }
        env.storage().persistent().set(&MKey::Bal(from.clone()), &b);
        Self::get_positions(env.clone(), from)
    }
}

// ------------------------------------------------------------ fixture
pub struct F {
    pub env: Env,
    pub id: Address,
    pub c: UltronMarketClient<'static>,
    pub token: Address,
    pub oracle_a: Address,
    pub oracle_b: Address,
    pub blend: Address,
}

const XLM: i128 = 10_000_000;

pub fn setup() -> F {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().with_mut(|l| l.timestamp = 1_800_000_000);
    let admin = Address::generate(&env);
    let issuer = Address::generate(&env);
    let sac = env.register_stellar_asset_contract_v2(issuer);
    let token = sac.address();
    let blend = env.register(MockBlend, ());
    MockBlendClient::new(&env, &blend).init(&token);
    let oracle_a = Address::generate(&env);
    let oracle_b = Address::generate(&env);
    let id = env.register(UltronMarket, ());
    let c = UltronMarketClient::new(&env, &id);
    c.initialize(&admin, &token, &blend, &oracle_a, &oracle_b, &(1_000_000 * XLM));
    F { env, id, c, token, oracle_a, oracle_b, blend }
}

pub fn trader(f: &F, amount: i128) -> Address {
    let t = Address::generate(&f.env);
    StellarAssetClient::new(&f.env, &f.token).mint(&t, &amount);
    t
}

pub fn bal(f: &F, a: &Address) -> i128 {
    token::Client::new(&f.env, &f.token).balance(a)
}

fn str_of(s: &String) -> std::string::String {
    let mut buf = std::vec![0u8; s.len() as usize];
    s.copy_into_slice(&mut buf);
    std::string::String::from_utf8(buf).unwrap()
}

/// Builds the Protocol 30 W... muxed address for (contract, id).
pub fn w_str(contract: &Address, id: u64) -> std::string::String {
    let c = str_of(&contract.to_string());
    let ck = stellar_strkey::Contract::from_string(&c).unwrap();
    let w = stellar_strkey::MuxedContract { contract_id: ck.0, id };
    std::string::String::from(w.to_string().as_str())
}

pub fn w(env: &Env, contract: &Address, id: u64) -> MuxedAddress {
    MuxedAddress::from_str(env, &w_str(contract, id))
}

const ARS: i128 = 3_623_500_000;

#[test]
fn initializes_eight_clubs_with_real_prices() {
    let f = setup();
    let clubs = f.c.get_clubs();
    assert_eq!(clubs.len(), 8);
    let expect = [3_623_500_000i128, 1_293_300_000, 1_917_400_000, 744_900_000, 2_687_300_000, 2_979_800_000, 2_120_500_000, 3_559_500_000];
    for i in 0..8u32 {
        assert_eq!(clubs.get(i).unwrap().price, expect[i as usize]);
        assert_eq!(clubs.get(i).unwrap().id, i + 1);
    }
    assert!(f.c.try_initialize(&f.oracle_a, &f.token, &f.blend, &f.oracle_a, &f.oracle_b, &1).is_err());
}

#[test]
fn muxed_w_addresses_route_to_the_right_club() {
    let f = setup();
    let t = trader(&f, 1000 * XLM);
    for id in 1..=8u64 {
        let s = w_str(&f.id, id);
        assert!(s.starts_with('W'), "club address must be a W strkey");
        let m = w(&f.env, &f.id, id);
        assert_eq!(m.address(), f.id);
        assert_eq!(m.id(), Some(id));
        let price = f.c.get_club(&(id as u32)).price;
        let pid = f.c.open_position(&t, &m, &Side::Long, &(10 * XLM), &2, &price, &50);
        assert_eq!(f.c.get_position(&pid).unwrap().club_id, id as u32);
    }
    std::println!("ARS W address in test: {}", w_str(&f.id, 1));
}

#[test]
fn rejects_muxed_address_of_another_contract_or_without_id() {
    let f = setup();
    let t = trader(&f, 1000 * XLM);
    let other = Address::generate(&f.env);
    let foreign = w(&f.env, &other, 1);
    assert_eq!(
        f.c.try_open_position(&t, &foreign, &Side::Long, &(10 * XLM), &2, &ARS, &50),
        Err(Ok(Error::InvalidClubAddress))
    );
    let plain = MuxedAddress::from(&f.id);
    assert_eq!(
        f.c.try_open_position(&t, &plain, &Side::Long, &(10 * XLM), &2, &ARS, &50),
        Err(Ok(Error::InvalidClubAddress))
    );
    let nine = w(&f.env, &f.id, 9);
    assert_eq!(
        f.c.try_open_position(&t, &nine, &Side::Long, &(10 * XLM), &2, &ARS, &50),
        Err(Ok(Error::InvalidClubAddress))
    );
}

#[test]
fn open_supplies_margin_to_blend_and_close_withdraws_it() {
    let f = setup();
    let t = trader(&f, 1000 * XLM);
    let ars = w(&f.env, &f.id, 1);
    let pid = f.c.open_position(&t, &ars, &Side::Long, &(100 * XLM), &5, &ARS, &50);
    assert_eq!(bal(&f, &t), 900 * XLM);
    assert_eq!(bal(&f, &f.blend), 100 * XLM, "margin must sit in Blend");
    assert_eq!(f.c.blend_supply_btokens(), 100 * XLM);
    assert_eq!(f.c.get_club(&1).open_interest, 500 * XLM);
    let r = f.c.close_position(&t, &pid);
    assert_eq!(r.pnl, 0);
    assert_eq!(r.payout, 100 * XLM);
    assert_eq!(bal(&f, &t), 1000 * XLM);
    assert_eq!(f.c.blend_supply_btokens(), 0);
    assert_eq!(f.c.get_club(&1).open_interest, 0);
    assert_eq!(f.c.try_close_position(&t, &pid), Err(Ok(Error::PositionClosed)));
}

#[test]
fn close_returns_blend_yield() {
    let f = setup();
    let t = trader(&f, 1000 * XLM);
    // House funds the mock pool with extra so interest can be paid.
    StellarAssetClient::new(&f.env, &f.token).mint(&f.blend, &(1000 * XLM));
    let ars = w(&f.env, &f.id, 1);
    let pid = f.c.open_position(&t, &ars, &Side::Long, &(100 * XLM), &1, &ARS, &50);
    MockBlendClient::new(&f.env, &f.blend).set_rate(&(BLEND_SCALAR_12 * 101 / 100)); // +1%
    let r = f.c.close_position(&t, &pid);
    assert_eq!(r.blend_yield, XLM);
    assert_eq!(r.payout, 101 * XLM);
}

#[test]
fn guard_price_moved() {
    let f = setup();
    let t = trader(&f, 1000 * XLM);
    let ars = w(&f.env, &f.id, 1);
    // expected 350.00 vs live 362.35 => 3.5% > 1%
    assert_eq!(
        f.c.try_open_position(&t, &ars, &Side::Long, &(10 * XLM), &2, &3_500_000_000, &100),
        Err(Ok(Error::PriceMoved))
    );
    assert_eq!(bal(&f, &t), 1000 * XLM, "nothing taken");
    // within 5% passes
    f.c.open_position(&t, &ars, &Side::Long, &(10 * XLM), &2, &3_500_000_000, &500);
}

#[test]
fn guard_club_is_full() {
    let f = setup();
    let t = trader(&f, 1000 * XLM);
    f.c.set_max_oi(&1, &(100 * XLM));
    let ars = w(&f.env, &f.id, 1);
    assert_eq!(
        f.c.try_open_position(&t, &ars, &Side::Long, &(20 * XLM), &10, &ARS, &50),
        Err(Ok(Error::ClubIsFull))
    );
    f.c.open_position(&t, &ars, &Side::Short, &(10 * XLM), &10, &ARS, &50);
    assert_eq!(
        f.c.try_open_position(&t, &ars, &Side::Long, &(1 * XLM), &1, &ARS, &50),
        Err(Ok(Error::ClubIsFull))
    );
}

#[test]
fn guard_trading_paused() {
    let f = setup();
    let t = trader(&f, 1000 * XLM);
    let ars = w(&f.env, &f.id, 1);
    f.c.set_paused(&1, &true);
    assert_eq!(
        f.c.try_open_position(&t, &ars, &Side::Long, &(10 * XLM), &2, &ARS, &50),
        Err(Ok(Error::TradingPaused))
    );
    f.c.set_paused(&1, &false);
    f.c.set_paused(&0, &true);
    assert_eq!(
        f.c.try_open_position(&t, &ars, &Side::Long, &(10 * XLM), &2, &ARS, &50),
        Err(Ok(Error::TradingPaused))
    );
}

#[test]
fn guard_max_clubs_counts_distinct_clubs() {
    let f = setup();
    let t = trader(&f, 10_000 * XLM);
    // Many open positions in the same club count as ONE club.
    let ars = w(&f.env, &f.id, 1);
    for _ in 0..9 {
        f.c.open_position(&t, &ars, &Side::Long, &(10 * XLM), &1, &ARS, &50);
    }
    // Opening every other listed club succeeds: 8 distinct clubs is the maximum possible.
    for id in 2..=8u64 {
        let m = w(&f.env, &f.id, id);
        let price = f.c.get_club(&(id as u32)).price;
        f.c.open_position(&t, &m, &Side::Short, &(10 * XLM), &1, &price, &50);
    }
    assert_eq!(f.c.get_trader_positions(&t).len(), 16);
    // Adding again to a club already held still succeeds.
    f.c.open_position(&t, &ars, &Side::Short, &(10 * XLM), &1, &ARS, &50);
    assert_eq!(MAX_CLUBS_PER_TRADER, NUM_CLUBS, "cap equals the number of listed clubs");
}

#[test]
fn oracle_dual_source_settles_and_moves_price() {
    let f = setup();
    let now = f.env.ledger().timestamp();
    let t = trader(&f, 1000 * XLM);
    let ars = w(&f.env, &f.id, 1);
    let long = f.c.open_position(&t, &ars, &Side::Long, &(100 * XLM), &5, &ARS, &50);
    let short_t = trader(&f, 1000 * XLM);
    let short = f.c.open_position(&short_t, &ars, &Side::Short, &(100 * XLM), &5, &ARS, &50);

    assert_eq!(f.c.submit_match_result(&f.oracle_a, &101, &1, &3, &1, &now), OracleOutcome::Pending);
    // same oracle twice
    assert_eq!(f.c.try_submit_match_result(&f.oracle_a, &101, &1, &3, &1, &now), Err(Ok(Error::DuplicateReport)));
    assert_eq!(f.c.submit_match_result(&f.oracle_b, &101, &1, &3, &1, &now), OracleOutcome::Settled);
    let s = f.c.get_settlement(&101, &1).unwrap();
    // 3-1 win: +4% +1% = +5%
    assert_eq!(s.old_price, ARS);
    assert_eq!(s.new_price, ARS * 10_500 / 10_000);
    assert_eq!(f.c.get_club(&1).price, s.new_price);
    assert_eq!(f.c.get_settlement(&101, &1).unwrap(), s);
    // duplicate match
    assert_eq!(f.c.try_submit_match_result(&f.oracle_a, &101, &1, &3, &1, &now), Err(Ok(Error::DuplicateMatch)));

    // Long gains 5% * 5x = 25% of margin = 25 XLM, paid from the short's loss.
    let rs = f.c.close_position(&short_t, &short);
    assert_eq!(rs.pnl, -25 * XLM);
    let rl = f.c.close_position(&t, &long);
    assert_eq!(rl.pnl, 25 * XLM);
    assert_eq!(bal(&f, &t), 1025 * XLM);
    assert_eq!(bal(&f, &short_t), 975 * XLM);
}

#[test]
fn oracle_conflict_pauses_club() {
    let f = setup();
    let now = f.env.ledger().timestamp();
    assert_eq!(f.c.submit_match_result(&f.oracle_a, &202, &3, &2, &0, &now), OracleOutcome::Pending);
    assert_eq!(f.c.submit_match_result(&f.oracle_b, &202, &3, &1, &0, &now), OracleOutcome::ConflictPaused);
    assert!(f.c.get_club(&3).paused);
    assert_eq!(f.c.get_club(&3).price, 1_917_400_000, "price unchanged on conflict");
    let t = trader(&f, 1000 * XLM);
    let mci = w(&f.env, &f.id, 3);
    assert_eq!(
        f.c.try_open_position(&t, &mci, &Side::Long, &(10 * XLM), &1, &1_917_400_000, &50),
        Err(Ok(Error::TradingPaused))
    );
    assert_eq!(f.c.try_submit_match_result(&f.oracle_a, &202, &3, &2, &0, &now), Err(Ok(Error::ConflictingScore)));
}

#[test]
fn oracle_rejects_stale_future_and_unknown_oracle() {
    let f = setup();
    let now = f.env.ledger().timestamp();
    assert_eq!(f.c.try_submit_match_result(&f.oracle_a, &1, &1, &1, &0, &(now - MAX_REPORT_AGE - 1)), Err(Ok(Error::StaleReport)));
    assert_eq!(f.c.try_submit_match_result(&f.oracle_a, &1, &1, &1, &0, &(now + 3600)), Err(Ok(Error::StaleReport)));
    let stranger = Address::generate(&f.env);
    assert_eq!(f.c.try_submit_match_result(&stranger, &1, &1, &1, &0, &now), Err(Ok(Error::NotOracle)));
    assert_eq!(f.c.try_submit_match_result(&f.oracle_a, &1, &9, &1, &0, &now), Err(Ok(Error::UnknownClub)));
}

#[test]
fn profit_is_capped_by_house_funds() {
    let f = setup();
    let now = f.env.ledger().timestamp();
    let t = trader(&f, 1000 * XLM);
    let ars = w(&f.env, &f.id, 1);
    let long = f.c.open_position(&t, &ars, &Side::Long, &(100 * XLM), &5, &ARS, &50);
    assert_eq!(f.c.submit_match_result(&f.oracle_a, &303, &1, &2, &0, &now), OracleOutcome::Pending);
    assert_eq!(f.c.submit_match_result(&f.oracle_b, &303, &1, &2, &0, &now), OracleOutcome::Settled);
    let r = f.c.close_position(&t, &long);
    assert_eq!(r.pnl, 0, "no counterparty losses yet, profit capped");
    assert_eq!(r.payout, 100 * XLM);
}

#[test]
fn winner_closing_first_gets_full_profit_from_house_reserve() {
    let f = setup();
    let now = f.env.ledger().timestamp();
    let admin_fund = trader(&f, 1000 * XLM);
    assert_eq!(f.c.fund_reserve(&admin_fund, &(500 * XLM)), 500 * XLM);
    assert_eq!(f.c.get_config().house_reserve, 500 * XLM);

    let long_t = trader(&f, 1000 * XLM);
    let short_t = trader(&f, 1000 * XLM);
    let ars = w(&f.env, &f.id, 1);
    let long = f.c.open_position(&long_t, &ars, &Side::Long, &(100 * XLM), &5, &ARS, &50);
    let short = f.c.open_position(&short_t, &ars, &Side::Short, &(100 * XLM), &5, &ARS, &50);
    // 3-2 win: +4% +1% per extra goal = +4%
    assert_eq!(f.c.submit_match_result(&f.oracle_a, &401, &1, &3, &2, &now), OracleOutcome::Pending);
    assert_eq!(f.c.submit_match_result(&f.oracle_b, &401, &1, &3, &2, &now), OracleOutcome::Settled);

    // Winner closes FIRST, while the losing short is still open.
    let rl = f.c.close_position(&long_t, &long);
    assert_eq!(rl.pnl, 20 * XLM, "winner paid full profit before loser closed");
    assert_eq!(rl.payout, 100 * XLM + 20 * XLM);
    assert_eq!(bal(&f, &long_t), 1020 * XLM);
    let cfg = f.c.get_config();
    assert_eq!(cfg.house_reserve, 480 * XLM, "profit advanced from the reserve");
    assert_eq!(cfg.house_pnl, 0);

    let rs = f.c.close_position(&short_t, &short);
    assert_eq!(rs.pnl, -20 * XLM);
    assert_eq!(bal(&f, &short_t), 980 * XLM);
    let cfg = f.c.get_config();
    assert_eq!(cfg.house_reserve + cfg.house_pnl, 500 * XLM, "loser's loss refills house funds");
}

#[test]
fn winner_closing_first_without_reserve_is_still_capped() {
    let f = setup();
    let now = f.env.ledger().timestamp();
    let long_t = trader(&f, 1000 * XLM);
    let short_t = trader(&f, 1000 * XLM);
    let ars = w(&f.env, &f.id, 1);
    let long = f.c.open_position(&long_t, &ars, &Side::Long, &(100 * XLM), &5, &ARS, &50);
    let short = f.c.open_position(&short_t, &ars, &Side::Short, &(100 * XLM), &5, &ARS, &50);
    f.c.submit_match_result(&f.oracle_a, &402, &1, &3, &2, &now);
    f.c.submit_match_result(&f.oracle_b, &402, &1, &3, &2, &now);
    assert_eq!(f.c.close_position(&long_t, &long).pnl, 0);
    assert_eq!(f.c.close_position(&short_t, &short).pnl, -20 * XLM);
}

#[test]
fn reserve_funding_and_admin_withdraw() {
    let f = setup();
    let a = trader(&f, 1000 * XLM);
    assert_eq!(f.c.try_fund_reserve(&a, &0), Err(Ok(Error::InvalidAmount)));
    f.c.fund_reserve(&a, &(100 * XLM));
    assert_eq!(bal(&f, &a), 900 * XLM);
    let to = Address::generate(&f.env);
    assert_eq!(f.c.try_withdraw_reserve(&to, &(200 * XLM)), Err(Ok(Error::InsufficientReserve)));
    assert_eq!(f.c.withdraw_reserve(&to, &(40 * XLM)), 60 * XLM);
    assert_eq!(bal(&f, &to), 40 * XLM);
}

#[test]
fn shared_espn_event_settles_both_clubs_separately() {
    let f = setup();
    let now = f.env.ledger().timestamp();
    let event = 740_001u64; // one ESPN event id, MCI (home) vs CHE (away)
    // MCI wins 2-1
    assert_eq!(f.c.submit_match_result(&f.oracle_a, &event, &3, &2, &1, &now), OracleOutcome::Pending);
    // CHE's first report for the same event is its own pending record, not a conflict with MCI.
    assert_eq!(f.c.submit_match_result(&f.oracle_a, &event, &4, &1, &2, &now), OracleOutcome::Pending);
    assert_eq!(f.c.submit_match_result(&f.oracle_b, &event, &3, &2, &1, &now), OracleOutcome::Settled);
    assert_eq!(f.c.submit_match_result(&f.oracle_b, &event, &4, &1, &2, &now), OracleOutcome::Settled);
    assert!(!f.c.get_club(&3).paused && !f.c.get_club(&4).paused);
    let mci = f.c.get_settlement(&event, &3).unwrap();
    let che = f.c.get_settlement(&event, &4).unwrap();
    assert_eq!((mci.goals_for, mci.goals_against), (2, 1));
    assert_eq!((che.goals_for, che.goals_against), (1, 2));
    assert_eq!(mci.new_price, 1_917_400_000i128 * 10_400 / 10_000);
    assert_eq!(che.new_price, 744_900_000i128 * 9_600 / 10_000);
    // duplicate per club
    assert_eq!(f.c.try_submit_match_result(&f.oracle_a, &event, &3, &2, &1, &now), Err(Ok(Error::DuplicateMatch)));
    assert!(f.c.get_pending(&event, &3).is_none());
}

#[test]
fn conflict_on_one_club_does_not_block_the_other_club_in_the_same_event() {
    let f = setup();
    let now = f.env.ledger().timestamp();
    let event = 740_002u64;
    assert_eq!(f.c.submit_match_result(&f.oracle_a, &event, &3, &2, &1, &now), OracleOutcome::Pending);
    assert_eq!(f.c.submit_match_result(&f.oracle_b, &event, &3, &0, &1, &now), OracleOutcome::ConflictPaused);
    assert!(f.c.get_club(&3).paused);
    assert!(f.c.get_conflict(&event, &3).is_some());
    assert!(f.c.get_conflict(&event, &4).is_none());
    assert_eq!(f.c.submit_match_result(&f.oracle_a, &event, &4, &1, &2, &now), OracleOutcome::Pending);
    assert_eq!(f.c.submit_match_result(&f.oracle_b, &event, &4, &1, &2, &now), OracleOutcome::Settled);
    assert!(!f.c.get_club(&4).paused);
}

#[test]
fn writes_extend_storage_ttl_beyond_thirty_days() {
    use soroban_sdk::testutils::storage::{Instance as _, Persistent as _};
    let f = setup();
    let day = 17_280u32;
    let inst = f.env.as_contract(&f.id, || f.env.storage().instance().get_ttl());
    assert!(inst >= 30 * day, "instance ttl {inst}");
    for id in 1..=8u32 {
        let ttl = f.env.as_contract(&f.id, || f.env.storage().persistent().get_ttl(&DataKey::Club(id)));
        assert!(ttl >= 30 * day, "club {id} ttl {ttl}");
    }
    let t = trader(&f, 1000 * XLM);
    let ars = w(&f.env, &f.id, 1);
    let pid = f.c.open_position(&t, &ars, &Side::Long, &(10 * XLM), &1, &ARS, &50);
    let now = f.env.ledger().timestamp();
    f.c.submit_match_result(&f.oracle_a, &501, &1, &1, &0, &now);
    let pttl = f.env.as_contract(&f.id, || f.env.storage().persistent().get_ttl(&DataKey::Position(pid)));
    let tttl = f.env.as_contract(&f.id, || f.env.storage().persistent().get_ttl(&DataKey::TraderPositions(t.clone())));
    let pend = f.env.as_contract(&f.id, || f.env.storage().persistent().get_ttl(&DataKey::Pending(501, 1)));
    assert!(pttl >= 30 * day && tttl >= 30 * day && pend >= 30 * day, "{pttl} {tttl} {pend}");
    f.c.submit_match_result(&f.oracle_b, &501, &1, &1, &0, &now);
    let st = f.env.as_contract(&f.id, || f.env.storage().persistent().get_ttl(&DataKey::Settled(501, 1)));
    assert!(st >= 30 * day, "settled ttl {st}");
    f.c.close_position(&t, &pid);

    // Let ~20 days pass, then a write bumps everything touched back above 30 days.
    f.env.ledger().with_mut(|l| l.sequence_number += 20 * day);
    let before = f.env.as_contract(&f.id, || f.env.storage().persistent().get_ttl(&DataKey::Club(2)));
    assert!(before < 14 * day, "club 2 ttl decayed to {before}");
    f.c.set_paused(&2, &false);
    let after = f.env.as_contract(&f.id, || f.env.storage().persistent().get_ttl(&DataKey::Club(2)));
    let inst2 = f.env.as_contract(&f.id, || f.env.storage().instance().get_ttl());
    assert!(after >= 30 * day && inst2 >= 30 * day, "{after} {inst2}");
}

#[test]
fn kickoff_lock_blocks_open_and_close_until_settlement() {
    let f = setup();
    let t = trader(&f, 1000 * XLM);
    let ars = w(&f.env, &f.id, 1);
    let now = f.env.ledger().timestamp();
    let kickoff = now + 600;

    // Schedule kickoff 10 minutes in the future: trading still succeeds before kickoff.
    f.c.set_next_kickoff(&1, &kickoff);
    assert_eq!(f.c.get_club(&1).next_kickoff_ts, kickoff);
    let pid = f.c.open_position(&t, &ars, &Side::Long, &(100 * XLM), &5, &ARS, &50);

    // Advance ledger to kickoff: both open_position and close_position reject with MatchInProgress.
    f.env.ledger().with_mut(|l| l.timestamp = kickoff);
    assert_eq!(
        f.c.try_open_position(&t, &ars, &Side::Long, &(50 * XLM), &2, &ARS, &50),
        Err(Ok(Error::MatchInProgress))
    );
    assert_eq!(
        f.c.try_close_position(&t, &pid),
        Err(Ok(Error::MatchInProgress))
    );

    // 2-of-2 oracle consensus settles the match -> clears next_kickoff_ts to 0 -> trading unlocks.
    let settle_ts = kickoff + 7200;
    f.env.ledger().with_mut(|l| l.timestamp = settle_ts);
    assert_eq!(f.c.submit_match_result(&f.oracle_a, &901, &1, &2, &1, &settle_ts), OracleOutcome::Pending);
    // Still locked after only 1 oracle report.
    assert_eq!(
        f.c.try_close_position(&t, &pid),
        Err(Ok(Error::MatchInProgress))
    );
    assert_eq!(f.c.submit_match_result(&f.oracle_b, &901, &1, &2, &1, &settle_ts), OracleOutcome::Settled);
    assert_eq!(f.c.get_club(&1).next_kickoff_ts, 0);

    // Now both close and new open succeed.
    let res = f.c.close_position(&t, &pid);
    assert_eq!(res.position_id, pid);
    let new_price = f.c.get_club(&1).price;
    let pid2 = f.c.open_position(&t, &ars, &Side::Short, &(50 * XLM), &2, &new_price, &50);
    assert!(pid2 > pid);
}

#[test]
fn kickoff_lock_only_affects_scheduled_club() {
    let f = setup();
    let t = trader(&f, 1000 * XLM);
    let ars = w(&f.env, &f.id, 1);
    let liv = w(&f.env, &f.id, 2);
    let now = f.env.ledger().timestamp();

    // Lock $ARS at current timestamp; $LIV remains unlocked.
    f.c.set_next_kickoff(&1, &now);
    assert_eq!(
        f.c.try_open_position(&t, &ars, &Side::Long, &(50 * XLM), &2, &ARS, &50),
        Err(Ok(Error::MatchInProgress))
    );
    let liv_price = f.c.get_club(&2).price;
    let pid = f.c.open_position(&t, &liv, &Side::Long, &(50 * XLM), &2, &liv_price, &50);
    assert_eq!(f.c.close_position(&t, &pid).position_id, pid);
}

// ------------------------------------------------------------ payout and schedule guards

/// Opens `margin` USDC Long and Short at 30x on club 1, settles `gf`-`ga`, closes both,
/// and returns (long pnl, short pnl, house funds before, house funds after).
fn straddle_30x(gf: u32, ga: u32) -> (i128, i128, i128, i128) {
    let f = setup();
    let now = f.env.ledger().timestamp();
    let funder = trader(&f, 1000 * XLM);
    f.c.fund_reserve(&funder, &(500 * XLM));
    let long_t = trader(&f, 1000 * XLM);
    let short_t = trader(&f, 1000 * XLM);
    let ars = w(&f.env, &f.id, 1);
    let long = f.c.open_position(&long_t, &ars, &Side::Long, &(100 * XLM), &30, &ARS, &50);
    let short = f.c.open_position(&short_t, &ars, &Side::Short, &(100 * XLM), &30, &ARS, &50);
    let before = f.c.get_config();
    let funds_before = before.house_pnl + before.house_reserve;
    f.c.submit_match_result(&f.oracle_a, &601, &1, &gf, &ga, &now);
    f.c.submit_match_result(&f.oracle_b, &601, &1, &gf, &ga, &now);
    let rl = f.c.close_position(&long_t, &long);
    let rs = f.c.close_position(&short_t, &short);
    let after = f.c.get_config();
    (rl.pnl, rs.pnl, funds_before, after.house_pnl + after.house_reserve)
}

#[test]
fn straddle_30x_is_zero_sum_no_free_money() {
    // 1-0 win: +4% x 30 = +120% raw, capped at +100% of margin.
    let (l, s, before, after) = straddle_30x(1, 0);
    assert_eq!(l, 100 * XLM, "1-0: long profit capped at margin");
    assert_eq!(s, -100 * XLM, "1-0: short loses its margin");
    assert_eq!(l + s, 0, "1-0: straddle nets zero");
    assert_eq!(after, before, "1-0: house funds untouched");

    // 3-0 win: +6% x 30 = +180% raw, still capped at +100%.
    let (l, s, before, after) = straddle_30x(3, 0);
    assert_eq!(l, 100 * XLM, "3-0: long profit capped at margin");
    assert_eq!(s, -100 * XLM, "3-0: short loses its margin");
    assert_eq!(l + s, 0, "3-0: straddle nets zero");
    assert_eq!(after, before, "3-0: house funds untouched");

    // 0-3 loss: the short is the winner and is capped the same way.
    let (l, s, before, after) = straddle_30x(0, 3);
    assert_eq!(l, -100 * XLM);
    assert_eq!(s, 100 * XLM);
    assert_eq!(l + s, 0);
    assert_eq!(after, before, "0-3: house funds untouched");
}

#[test]
fn profit_cap_is_symmetric_at_low_leverage_too() {
    let f = setup();
    let now = f.env.ledger().timestamp();
    let funder = trader(&f, 1000 * XLM);
    f.c.fund_reserve(&funder, &(500 * XLM));
    let t = trader(&f, 1000 * XLM);
    let ars = w(&f.env, &f.id, 1);
    // 5x on a 1-0 win is +20%, under the cap: unchanged.
    let pid = f.c.open_position(&t, &ars, &Side::Long, &(100 * XLM), &5, &ARS, &50);
    f.c.submit_match_result(&f.oracle_a, &602, &1, &1, &0, &now);
    f.c.submit_match_result(&f.oracle_b, &602, &1, &1, &0, &now);
    assert_eq!(f.c.close_position(&t, &pid).pnl, 20 * XLM);
}

const BAR: i128 = 2_979_800_000;

#[test]
fn scheduled_match_uses_onchain_odds_bps() {
    let f = setup();
    let now = f.env.ledger().timestamp();
    let funder = trader(&f, 2000 * XLM);
    f.c.fund_reserve(&funder, &(1000 * XLM));
    let kickoff = now + 3600;
    let bar_match = 401_882_754u64;
    // Barcelona as a heavy favourite: +1.24% win, -3.04% draw, -7.14% loss.
    f.c.schedule_match(&6, &bar_match, &kickoff, &124, &-304, &-714);
    let c = f.c.get_club(&6);
    assert_eq!((c.next_match_id, c.next_kickoff_ts), (bar_match, kickoff));
    assert_eq!((c.next_win_bps, c.next_draw_bps, c.next_lose_bps), (124, -304, -714));

    // Invalid odds are rejected.
    assert_eq!(f.c.try_schedule_match(&6, &bar_match, &kickoff, &0, &-304, &-714), Err(Ok(Error::InvalidOdds)));
    assert_eq!(f.c.try_schedule_match(&6, &bar_match, &kickoff, &124, &-304, &0), Err(Ok(Error::InvalidOdds)));
    assert_eq!(f.c.try_schedule_match(&6, &bar_match, &kickoff, &5001, &-304, &-714), Err(Ok(Error::InvalidOdds)));
    assert_eq!(f.c.try_schedule_match(&6, &bar_match, &kickoff, &124, &-5001, &-714), Err(Ok(Error::InvalidOdds)));
    assert_eq!(f.c.try_schedule_match(&6, &0, &kickoff, &124, &-304, &-714), Err(Ok(Error::InvalidOdds)));

    let long_t = trader(&f, 1000 * XLM);
    let short_t = trader(&f, 1000 * XLM);
    let bar = w(&f.env, &f.id, 6);
    let long = f.c.open_position(&long_t, &bar, &Side::Long, &(10 * XLM), &5, &BAR, &50);
    let short = f.c.open_position(&short_t, &bar, &Side::Short, &(10 * XLM), &5, &BAR, &50);

    // 1-0 win for the favourite: price moves by the stored +124 bps, not the flat +400.
    f.c.submit_match_result(&f.oracle_a, &bar_match, &6, &1, &0, &now);
    f.c.submit_match_result(&f.oracle_b, &bar_match, &6, &1, &0, &now);
    let c = f.c.get_club(&6);
    assert_eq!(c.price, BAR * 10_124 / 10_000);
    assert_eq!(c.next_kickoff_ts, 0);
    assert_eq!(c.next_match_id, 0);
    assert_eq!((c.next_win_bps, c.next_draw_bps, c.next_lose_bps), (0, 0, 0));

    // 10 USDC at 5x: long +0.62, short -0.62 (matches the ticket preview).
    let rl = f.c.close_position(&long_t, &long);
    let rs = f.c.close_position(&short_t, &short);
    let expect = 10 * XLM * 5 * (c.price - BAR) / BAR;
    assert_eq!(rl.pnl, expect);
    assert_eq!(rs.pnl, -expect);
    assert!(rl.pnl == 6_200_000, "about +0.62 USDC, got {}", rl.pnl);

    // Draw and loss use the stored draw/lose bps.
    for (gf, ga, bps) in [(1u32, 1u32, -304i128), (0, 2, -714)] {
        let f = setup();
        let now = f.env.ledger().timestamp();
        f.c.schedule_match(&6, &bar_match, &(now + 3600), &124, &-304, &-714);
        f.c.submit_match_result(&f.oracle_a, &bar_match, &6, &gf, &ga, &now);
        f.c.submit_match_result(&f.oracle_b, &bar_match, &6, &gf, &ga, &now);
        assert_eq!(f.c.get_club(&6).price, BAR * (10_000 + bps) / 10_000, "{gf}-{ga}");
    }

    // A historical match with no scheduled odds keeps the goal-margin formula.
    let f = setup();
    let now = f.env.ledger().timestamp();
    f.c.submit_match_result(&f.oracle_a, &77, &6, &1, &0, &now);
    f.c.submit_match_result(&f.oracle_b, &77, &6, &1, &0, &now);
    assert_eq!(f.c.get_club(&6).price, BAR * 10_400 / 10_000);
}

#[test]
fn late_settlement_of_old_match_does_not_unlock_live_match() {
    let f = setup();
    let t = trader(&f, 1000 * XLM);
    let ars = w(&f.env, &f.id, 1);
    let now = f.env.ledger().timestamp();
    let kickoff = now + 600;
    let live_match = 900_002u64;
    let old_match = 900_001u64;

    f.c.schedule_match(&1, &live_match, &kickoff, &198, &-233, &-646);
    let pid = f.c.open_position(&t, &ars, &Side::Long, &(100 * XLM), &5, &ARS, &50);

    // Kickoff passes: trading locks.
    f.env.ledger().with_mut(|l| l.timestamp = kickoff + 60);
    let ts = kickoff + 60;
    assert_eq!(f.c.try_close_position(&t, &pid), Err(Ok(Error::MatchInProgress)));

    // The previous match is settled late, while the scheduled match is live.
    f.c.submit_match_result(&f.oracle_a, &old_match, &1, &2, &0, &ts);
    assert_eq!(f.c.submit_match_result(&f.oracle_b, &old_match, &1, &2, &0, &ts), OracleOutcome::Settled);
    let c = f.c.get_club(&1);
    assert_eq!(c.next_kickoff_ts, kickoff, "late old settlement must keep the lock");
    assert_eq!(c.next_match_id, live_match);
    assert_eq!((c.next_win_bps, c.next_draw_bps, c.next_lose_bps), (198, -233, -646));
    // Old match had no scheduled odds of its own: goal-margin formula (+5% for a 2-goal win).
    assert_eq!(c.price, ARS * 10_500 / 10_000);
    assert_eq!(f.c.try_close_position(&t, &pid), Err(Ok(Error::MatchInProgress)));
    let price = c.price;
    assert_eq!(
        f.c.try_open_position(&t, &ars, &Side::Short, &(10 * XLM), &2, &price, &50),
        Err(Ok(Error::MatchInProgress))
    );

    // Settling the scheduled match unlocks trading and pays the stored win odds.
    let ft = kickoff + 7200;
    f.env.ledger().with_mut(|l| l.timestamp = ft);
    f.c.submit_match_result(&f.oracle_a, &live_match, &1, &1, &0, &ft);
    f.c.submit_match_result(&f.oracle_b, &live_match, &1, &1, &0, &ft);
    let c = f.c.get_club(&1);
    assert_eq!(c.price, price * 10_198 / 10_000);
    assert_eq!(c.next_kickoff_ts, 0);
    assert_eq!(c.next_match_id, 0);
    assert_eq!(f.c.close_position(&t, &pid).position_id, pid);
}
