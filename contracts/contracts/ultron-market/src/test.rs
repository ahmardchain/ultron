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
fn guard_max_clubs_reached() {
    let f = setup();
    let t = trader(&f, 10_000 * XLM);
    // 8 open positions, all on ARS
    let ars = w(&f.env, &f.id, 1);
    for _ in 0..8 {
        f.c.open_position(&t, &ars, &Side::Long, &(10 * XLM), &1, &ARS, &50);
    }
    // another on ARS is fine (already in that club)
    let extra = f.c.open_position(&t, &ars, &Side::Long, &(10 * XLM), &1, &ARS, &50);
    f.c.close_position(&t, &extra);
    // a 9th position in a new club... trader has 8 open positions, none on LIV
    let liv = w(&f.env, &f.id, 2);
    let liv_price = f.c.get_club(&2).price;
    assert_eq!(
        f.c.try_open_position(&t, &liv, &Side::Long, &(10 * XLM), &1, &liv_price, &50),
        Err(Ok(Error::MaxClubsReached))
    );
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
    let s = f.c.get_settlement(&101).unwrap();
    // 3-1 win: +4% +1% = +5%
    assert_eq!(s.old_price, ARS);
    assert_eq!(s.new_price, ARS * 10_500 / 10_000);
    assert_eq!(f.c.get_club(&1).price, s.new_price);
    assert_eq!(f.c.get_settlement(&101).unwrap(), s);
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
