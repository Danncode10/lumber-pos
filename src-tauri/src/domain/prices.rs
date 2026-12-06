//! Price history rules (owner's request, PLAN 1.2): every change of an item's prices is kept, so an
//! old price is never lost and staff never need a second item with a slightly different description to
//! keep it. Also the "same item?" hint shown when a new item's description looks like an existing one.

use super::money::Cents;
use serde::Serialize;

/// The prices of an item that are remembered, in the old Stock Maintenance's words.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum PriceField {
    /// Cash Price (the selling price, VAT included).
    Cash,
    /// Unit Price: what the store paid.
    Cost,
    Credit,
    PriceA,
    PriceB,
}

impl PriceField {
    pub const ALL: [Self; 5] = [
        Self::Cash,
        Self::Cost,
        Self::Credit,
        Self::PriceA,
        Self::PriceB,
    ];

    /// Stored in `price_changes.field`.
    pub fn key(self) -> &'static str {
        match self {
            Self::Cash => "cash",
            Self::Cost => "cost",
            Self::Credit => "credit",
            Self::PriceA => "price_a",
            Self::PriceB => "price_b",
        }
    }

    pub fn from_key(key: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|f| f.key() == key)
    }
}

/// An item's remembered prices at one moment.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct Prices {
    pub cash: Cents,
    pub cost: Cents,
    pub credit: Cents,
    pub price_a: Cents,
    pub price_b: Cents,
}

impl Prices {
    pub fn get(&self, f: PriceField) -> Cents {
        match f {
            PriceField::Cash => self.cash,
            PriceField::Cost => self.cost,
            PriceField::Credit => self.credit,
            PriceField::PriceA => self.price_a,
            PriceField::PriceB => self.price_b,
        }
    }
}

/// One change to write: `old` is `None` for an item's first price.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Change {
    pub field: PriceField,
    pub old: Option<Cents>,
    pub new: Cents,
}

/// What changed between two saves of an item.
pub fn changes(old: &Prices, new: &Prices) -> Vec<Change> {
    PriceField::ALL
        .into_iter()
        .filter(|&f| old.get(f) != new.get(f))
        .map(|f| Change {
            field: f,
            old: Some(old.get(f)),
            new: new.get(f),
        })
        .collect()
}

/// The first prices of a new (or imported) item: Cash Price and Unit Price always, the others when set.
pub fn starting(p: &Prices) -> Vec<Change> {
    PriceField::ALL
        .into_iter()
        .filter(|&f| matches!(f, PriceField::Cash | PriceField::Cost) || p.get(f) != 0)
        .map(|f| Change {
            field: f,
            old: None,
            new: p.get(f),
        })
        .collect()
}

/// An item's price at a moment, from the changes of one of its prices (oldest first, as
/// `(changed_at, old, new)`): the last change on or before `at_ms`; before the first change, the
/// price that change replaced (or, for an item added later, its first price); with no changes, the
/// price it has now. Used for invoices encoded with an earlier Date (owner, 2026-12-06).
pub fn value_at(changes: &[(i64, Option<Cents>, Cents)], at_ms: i64, current: Cents) -> Cents {
    let mut last = None;
    for &(at, old, new) in changes {
        if at <= at_ms {
            last = Some(new);
        } else {
            return last.unwrap_or(old.unwrap_or(new));
        }
    }
    last.unwrap_or(current)
}

// ── "Same item?" hint ───────────────────────────────────────────────────────

/// Letters of a description, upper case, without spaces or punctuation.
fn letters(s: &str) -> String {
    s.chars()
        .filter(char::is_ascii_alphabetic)
        .map(|c| c.to_ascii_uppercase())
        .collect()
}

/// Digits of a description in order ("1/2 X 3" → "123"): sizes must match exactly.
fn digits(s: &str) -> String {
    s.chars().filter(char::is_ascii_digit).collect()
}

/// Edit distance, giving up past `max` (returns `max + 1`).
fn distance_upto(a: &[u8], b: &[u8], max: usize) -> usize {
    if a.len().abs_diff(b.len()) > max {
        return max + 1;
    }
    let mut prev: Vec<usize> = (0..=b.len()).collect();
    for (i, ca) in a.iter().enumerate() {
        let mut cur = vec![i + 1; b.len() + 1];
        for (j, cb) in b.iter().enumerate() {
            let cost = usize::from(ca != cb);
            cur[j + 1] = (prev[j] + cost).min(prev[j + 1] + 1).min(cur[j] + 1);
        }
        if cur.iter().min().copied().unwrap_or(0) > max {
            return max + 1;
        }
        prev = cur;
    }
    prev[b.len()]
}

/// True when two descriptions are probably the same item typed differently: the same sizes (digits)
/// and the same words give or take a typo or two ("COMBINATION WRENCH 10" ~ "COMBINATION  WRENCH 10.",
/// "PLYWOOD 1/4" ~ "PLYWOD 1/4"; never "RIVETS 1/4" ~ "RIVETS 3/16").
pub fn looks_same(a: &str, b: &str) -> bool {
    if digits(a) != digits(b) {
        return false;
    }
    let (la, lb) = (letters(a), letters(b));
    if la.is_empty() || lb.is_empty() {
        return false;
    }
    let allowed = match la.len().min(lb.len()) {
        0..=4 => 0,
        5..=11 => 1,
        _ => 2,
    };
    distance_upto(la.as_bytes(), lb.as_bytes(), allowed) <= allowed
}

#[cfg(test)]
mod tests {

    #[test]
    fn the_price_on_a_day_comes_from_the_changes() {
        // ₱350 from day 1, ₱375 from day 20, ₱300 from day 30 (days as numbers here).
        let ch = [
            (1, None, 35_000),
            (20, Some(35_000), 37_500),
            (30, Some(37_500), 30_000),
        ];
        assert_eq!(value_at(&ch, 10, 30_000), 35_000);
        assert_eq!(
            value_at(&ch, 20, 30_000),
            37_500,
            "a change on that moment counts"
        );
        assert_eq!(value_at(&ch, 25, 30_000), 37_500);
        assert_eq!(value_at(&ch, 40, 30_000), 30_000);
        assert_eq!(
            value_at(&ch, 0, 30_000),
            35_000,
            "before the item was added: its first price"
        );
        // History that starts with a change (no first price kept): before it, the replaced price.
        assert_eq!(value_at(&[(20, Some(35_000), 37_500)], 10, 37_500), 35_000);
        assert_eq!(
            value_at(&[], 10, 26_500),
            26_500,
            "no history: today's price"
        );
    }

    use super::*;

    fn p(cash: Cents, cost: Cents) -> Prices {
        Prices {
            cash,
            cost,
            ..Prices::default()
        }
    }

    #[test]
    fn only_what_changed_is_recorded() {
        let mut new = p(30_000, 25_000);
        new.credit = 31_000;
        let c = changes(&p(28_000, 25_000), &new);
        assert_eq!(
            c,
            vec![
                Change {
                    field: PriceField::Cash,
                    old: Some(28_000),
                    new: 30_000
                },
                Change {
                    field: PriceField::Credit,
                    old: Some(0),
                    new: 31_000
                },
            ]
        );
        assert!(changes(&new, &new).is_empty());
    }

    #[test]
    fn a_new_item_starts_with_cash_and_cost_and_any_other_price_set() {
        let mut n = p(30_000, 0);
        n.price_b = 29_000;
        let fields: Vec<PriceField> = starting(&n).iter().map(|c| c.field).collect();
        assert_eq!(
            fields,
            vec![PriceField::Cash, PriceField::Cost, PriceField::PriceB]
        );
        assert!(starting(&n).iter().all(|c| c.old.is_none()));
    }

    #[test]
    fn keys_round_trip() {
        for f in PriceField::ALL {
            assert_eq!(PriceField::from_key(f.key()), Some(f));
        }
        assert_eq!(PriceField::from_key("x"), None);
    }

    #[test]
    fn the_same_item_typed_differently_is_spotted() {
        assert!(looks_same(
            "COMBINATION WRENCH 10",
            "combination  wrench 10."
        ));
        assert!(looks_same("PLYWOOD MARINE 1/4", "PLYWOD MARINE 1/4"));
        assert!(looks_same("TEST HAMMER", "TEST HAMMER "));
    }

    #[test]
    fn different_sizes_and_different_items_are_not() {
        assert!(!looks_same("RIVETS 1/4", "RIVETS 3/16"));
        assert!(!looks_same(
            "COMBINATION WRENCH 10",
            "COMBINATION WRENCH 11"
        ));
        assert!(!looks_same("TABLE WRENCH 10 CHINA", "TABLE WRENCH 10 HD"));
        assert!(!looks_same("NAIL", "NAIL 2"));
        assert!(!looks_same("PVC", "PVA"));
        assert!(!looks_same("123", "123"));
    }
}
