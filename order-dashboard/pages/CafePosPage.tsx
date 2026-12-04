import { useEffect, useMemo, useState } from "react";
import {
  Search01Icon,
  Store01Icon,
  ShoppingBag01Icon,
  TruckDeliveryIcon,
  RestaurantTableIcon,
  UserIcon,
  Add01Icon,
  MinusSignIcon,
  Delete02Icon,
  StickyNote01Icon,
  PauseIcon,
  SentIcon,
  PrinterIcon,
  CreditCardIcon,
  Cancel01Icon,
  PlusSignIcon,
  Edit02Icon,
} from "hugeicons-react";
import VegBadge from "../components/VegBadge";
import {
  getMenuCategories,
  getMenuItems,
  getTables,
  getCustomersList,
  createCustomer,
  submitOrder,
  getSettings,
  completePayment,
  getCustomer,
  getOffers,
} from "../lib/api";
import { buildKotHtml, buildInvoiceHtml, printHtml } from "../lib/print";
import { useTranslation } from "../lib/i18n";
import { detectEligibleDiscounts, detectFreebieSuggestions } from "../lib/offers";

const ORDER_TYPES = [
  { key: "dine-in", labelKey: "pos.dineIn", icon: Store01Icon },
  { key: "takeaway", labelKey: "pos.takeaway", icon: ShoppingBag01Icon },
  { key: "delivery", labelKey: "pos.delivery", icon: TruckDeliveryIcon },
];

const SETTLE_METHODS = [
  { key: "cash", label: "Cash" },
  { key: "card", label: "Card" },
  { key: "upi", label: "UPI" },
  { key: "split", label: "Split" },
  { key: "due", label: "Due" },
  { key: "other", label: "Other" },
];

function formatCurrency(n) {
  return `₹${n.toLocaleString("en-IN")}`;
}

function isPhotoUrl(value) {
  return typeof value === "string" && value.startsWith("data:image");
}

function lineTotal(line) {
  const addonsTotal = line.addons.reduce((s, a) => s + a.price, 0);
  return (line.unitPrice + addonsTotal) * line.qty;
}

export default function CafePosPage() {
  const { t } = useTranslation();
  const [categories, setCategories] = useState(["All"]);
  const [activeCategory, setActiveCategory] = useState("All");
  const [search, setSearch] = useState("");
  const [items, setItems] = useState([]);
  const [itemsLoading, setItemsLoading] = useState(true);
  const [allItemsById, setAllItemsById] = useState({});
  const [offers, setOffers] = useState([]);
  const [excludedOfferIds, setExcludedOfferIds] = useState(() => new Set());

  const [tables, setTables] = useState([]);
  const [customers, setCustomers] = useState([]);

  const [orderType, setOrderType] = useState("dine-in");
  const [tableId, setTableId] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [orderNotes, setOrderNotes] = useState("");
  const [discountPercent, setDiscountPercent] = useState(0);

  const [cart, setCart] = useState([]);
  const [configuring, setConfiguring] = useState(null);
  const [status, setStatus] = useState("");

  const [showSettle, setShowSettle] = useState(false);
  const [settleMethod, setSettleMethod] = useState("cash");
  const [customerPaid, setCustomerPaid] = useState("");
  const [settleTip, setSettleTip] = useState("0");
  const [splitCash, setSplitCash] = useState("");
  const [splitUpi, setSplitUpi] = useState("");
  const [settling, setSettling] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [useLoyalty, setUseLoyalty] = useState(false);
  const [useWallet, setUseWallet] = useState(false);

  const [complimentary, setComplimentary] = useState(false);
  const [salesReturn, setSalesReturn] = useState(false);

  const [showAddCustomer, setShowAddCustomer] = useState(false);
  const [newCustomerPhone, setNewCustomerPhone] = useState("");
  const [newCustomerName, setNewCustomerName] = useState("");
  const [addCustomerError, setAddCustomerError] = useState("");
  const [addingCustomer, setAddingCustomer] = useState(false);
  const [restaurantName, setRestaurantName] = useState("");
  const [fssai, setFssai] = useState("");
  const [gstin, setGstin] = useState("");
  const [applyGst, setApplyGst] = useState(true);
  const [defaultTaxPercent, setDefaultTaxPercent] = useState(5);
  const [cgstPercent, setCgstPercent] = useState(0);
  const [sgstPercent, setSgstPercent] = useState(0);
  const [igstPercent, setIgstPercent] = useState(0);
  const [orderPreferences, setOrderPreferences] = useState([]);
  const [showPresetSuggestions, setShowPresetSuggestions] = useState(false);

  async function handleAddCustomer() {
    setAddCustomerError("");
    if (!newCustomerPhone.trim()) {
      setAddCustomerError("Enter a phone number.");
      return;
    }
    setAddingCustomer(true);
    try {
      const customer = await createCustomer({ phone: newCustomerPhone.trim(), name: newCustomerName.trim() || "Guest" });
      setCustomers((prev) => [...prev, customer]);
      setCustomerId(customer._id);
      setShowAddCustomer(false);
      setNewCustomerPhone("");
      setNewCustomerName("");
    } catch (err) {
      setAddCustomerError(err instanceof Error ? err.message : "Could not add customer");
    } finally {
      setAddingCustomer(false);
    }
  }

  useEffect(() => {
    getMenuCategories().then(setCategories);
    getTables().then(setTables);
    getCustomersList().then(setCustomers);
    getSettings().then((s: any) => {
      setRestaurantName(s.restaurant?.name ?? "");
      setFssai(s.invoice?.fssai ?? "");
      setGstin(s.tax?.gstin ?? "");
      setApplyGst(s.tax?.applyGst !== false);
      const { cgstPercent: cgst, sgstPercent: sgst, igstPercent: igst } = s.tax ?? {};
      setCgstPercent(cgst ?? 0);
      setSgstPercent(sgst ?? 0);
      setIgstPercent(igst ?? 0);
      const configured = cgst != null || sgst != null || igst != null;
      // CGST+SGST (intra-state) and IGST (inter-state) are alternatives, not
      // additive — a business fills in one or the other, never both at
      // once, so summing all three would double the rate whenever both
      // happen to be set (e.g. leftover demo data).
      const intraState = (cgst ?? 0) + (sgst ?? 0);
      setDefaultTaxPercent(configured ? (intraState > 0 ? intraState : igst ?? 0) : 5);
      setOrderPreferences(s.orderPreferences ?? []);
    });
    getOffers().then(setOffers);
    getMenuItems().then((all) => setAllItemsById(Object.fromEntries(all.map((i) => [i._id, i]))));
  }, []);

  useEffect(() => {
    // A category click fires a fresh request without cancelling any request
    // already in flight (e.g. from the previous category, or the very
    // first load after a refresh racing the outlet-switcher's own fetch).
    // Without this guard, whichever response happens to land last wins —
    // so an older, slower response could overwrite a newer one, making
    // items seem to vanish or need a few repeat clicks to "stick".
    let cancelled = false;
    setItemsLoading(true);
    getMenuItems({ category: activeCategory, search })
      .then((data) => {
        if (cancelled) return;
        setItems(data);
      })
      .catch(() => {
        if (cancelled) return;
        setItems([]);
      })
      .finally(() => {
        if (!cancelled) setItemsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeCategory, search]);

  useEffect(() => {
    if (!status) return;
    const t = setTimeout(() => setStatus(""), 2500);
    return () => clearTimeout(t);
  }, [status]);

  useEffect(() => {
    if (!customerId) {
      setSelectedCustomer(null);
      return;
    }
    getCustomer(customerId).then(setSelectedCustomer);
  }, [customerId]);

  // editingLine, when passed, pre-fills the sheet from an existing cart line
  // (reopened from the cart side) instead of starting fresh — addConfiguredToCart
  // then updates that line in place rather than appending a new one.
  function openConfigure(item, editingLine = null) {
    if (!item.available) return;
    setShowPresetSuggestions(false);
    const variant = editingLine
      ? item.variants.find((v) => editingLine.name === `${item.name} (${v.name})`) ?? null
      : item.variants[0] ?? null;
    setConfiguring({
      item,
      variant,
      addons: editingLine ? editingLine.addons : [],
      qty: editingLine ? editingLine.qty : 1,
      notes: editingLine ? editingLine.notes : "",
      editingLineId: editingLine ? editingLine.id : null,
    });
  }

  // The item card's "+" — adds straight to the cart with the item's first
  // variant (if any) and no add-ons, merging into a matching existing line
  // instead of piling up duplicates on repeated taps. Variant/add-ons can
  // still be set afterwards from the cart side (see the cart line's edit
  // button below), which is what openConfigure(item, editingLine) is for.
  function quickAddToCart(item, e) {
    e.stopPropagation();
    if (!item.available) return;
    const variant = item.variants[0] ?? null;
    const unitPrice = variant ? variant.price : item.price;
    const name = variant ? `${item.name} (${variant.name})` : item.name;
    setCart((prev) => {
      const idx = prev.findIndex(
        (l) => l.itemId === item._id && l.name === name && l.addons.length === 0 && !l.notes && !l.isFreeOffer
      );
      if (idx !== -1) {
        return prev.map((l, i) => (i === idx ? { ...l, qty: l.qty + 1 } : l));
      }
      return [
        ...prev,
        {
          id: `${item._id}-${Date.now()}`,
          itemId: item._id,
          name,
          category: item.category,
          unitPrice,
          qty: 1,
          addons: [],
          notes: "",
          tax: item.tax ?? 0,
        },
      ];
    });
  }

  function toggleAddon(addon) {
    setConfiguring((c) => {
      const exists = c.addons.some((a) => a.name === addon.name);
      return {
        ...c,
        addons: exists ? c.addons.filter((a) => a.name !== addon.name) : [...c.addons, addon],
      };
    });
  }

  function addConfiguredToCart() {
    if (!configuring) return;
    const { item, variant, addons, qty, notes, editingLineId } = configuring;
    const unitPrice = variant ? variant.price : item.price;
    const name = variant ? `${item.name} (${variant.name})` : item.name;
    if (editingLineId) {
      setCart((prev) =>
        prev.map((l) => (l.id === editingLineId ? { ...l, name, unitPrice, qty, addons, notes } : l))
      );
    } else {
      setCart((prev) => [
        ...prev,
        {
          id: `${item._id}-${Date.now()}`,
          itemId: item._id,
          name,
          category: item.category,
          unitPrice,
          qty,
          addons,
          notes,
          tax: item.tax ?? 0,
        },
      ]);
    }
    setConfiguring(null);
  }

  function updateQty(lineId, delta) {
    setCart((prev) =>
      prev
        .map((l) => (l.id === lineId ? { ...l, qty: Math.max(1, l.qty + delta) } : l))
        .filter((l) => l.qty > 0)
    );
  }

  function removeLine(lineId) {
    setCart((prev) => prev.filter((l) => l.id !== lineId));
  }

  const subtotal = useMemo(() => cart.reduce((s, l) => s + lineTotal(l), 0), [cart]);
  const discountAmount = Math.round((subtotal * discountPercent) / 100);
  const taxableAmount = subtotal - discountAmount;
  // Also tracks the nominal weighted rate (pre-rupee-rounding) alongside the
  // tax rupee amount itself, so the "Tax (X%)" label can show the actual
  // configured rate (e.g. "5%") instead of back-deriving a percentage from
  // the rounded rupee figure — on a small cart that rounding alone can turn
  // an exact 5% into something that reads back as "5.7%".
  const { taxAmount, effectiveTaxPercent } = useMemo(() => {
    if (!applyGst || taxableAmount <= 0) return { taxAmount: 0, effectiveTaxPercent: 0 };
    let amount = 0;
    let weightedRateSum = 0;
    for (const l of cart) {
      const lineAmount = lineTotal(l);
      const lineTaxable = lineAmount - Math.round((lineAmount * discountPercent) / 100);
      // An item with no tax % of its own (left blank/0 in Menu Management)
      // falls back to Settings -> GST/Tax's CGST+SGST(+IGST) rate instead
      // of being treated as genuinely tax-exempt.
      const rate = l.tax || defaultTaxPercent;
      amount += Math.round((lineTaxable * rate) / 100);
      weightedRateSum += lineTaxable * rate;
    }
    return { taxAmount: amount, effectiveTaxPercent: Math.round((weightedRateSum / taxableAmount) * 10) / 10 };
  }, [cart, discountPercent, applyGst, defaultTaxPercent, taxableAmount]);
  const eligibleOfferDiscounts = useMemo(() => detectEligibleDiscounts(cart, offers), [cart, offers]);
  const appliedOfferDiscounts = useMemo(
    () => eligibleOfferDiscounts.filter((d) => !excludedOfferIds.has(d.offer._id)),
    [eligibleOfferDiscounts, excludedOfferIds],
  );
  const offerDiscountAmount = appliedOfferDiscounts.reduce((s, d) => s + d.discountAmount, 0);
  const freebieSuggestions = useMemo(() => {
    const eligible = detectFreebieSuggestions(cart, offers);
    return eligible.filter((o) => !cart.some((l) => l.isFreeOffer && l.offerId === o._id));
  }, [cart, offers]);
  // Combined with the manual discount for anything persisted/printed (order
  // record, invoice) so subtotal - discount + tax still reconciles to total;
  // kept separate from `discountAmount` on screen so staff can see exactly
  // how much came from a manual % vs. an automatic offer.
  const combinedDiscountAmount = discountAmount + offerDiscountAmount;
  const total = Math.max(0, taxableAmount + taxAmount - offerDiscountAmount);

  function toggleOfferExcluded(offerId) {
    setExcludedOfferIds((prev) => {
      const next = new Set(prev);
      if (next.has(offerId)) next.delete(offerId);
      else next.add(offerId);
      return next;
    });
  }

  function addFreebieToCart(offer) {
    const item = allItemsById[offer.freeItemId];
    if (!item) return;
    if (cart.some((l) => l.isFreeOffer && l.offerId === offer._id)) return;
    setCart((prev) => [
      ...prev,
      {
        id: `free-${offer._id}-${Date.now()}`,
        itemId: item._id,
        name: `${item.name} (Free — Offer)`,
        category: item.category,
        unitPrice: 0,
        qty: 1,
        addons: [],
        notes: "",
        tax: 0,
        isFreeOffer: true,
        offerId: offer._id,
      },
    ]);
  }

  const loyaltyApplied = useLoyalty && selectedCustomer ? Math.min(selectedCustomer.loyaltyPoints, total) : 0;
  const walletApplied =
    useWallet && selectedCustomer ? Math.min(selectedCustomer.walletBalance, Math.max(0, total - loyaltyApplied)) : 0;
  const amountToCollect = Math.max(0, total - loyaltyApplied - walletApplied);

  function buildOrderPayload(extra = {}) {
    return {
      orderType,
      tableId: orderType === "dine-in" ? tableId : null,
      customerId,
      notes: orderNotes,
      items: cart,
      subtotal,
      discountPercent,
      discountAmount: combinedDiscountAmount,
      taxAmount,
      total,
      ...extra,
    };
  }

  function canCheckout() {
    if (cart.length === 0) {
      setStatus("Add at least one item to the cart first.");
      return false;
    }
    if (orderType === "dine-in" && !tableId) {
      setStatus("Select a table for a dine-in order.");
      return false;
    }
    return true;
  }

  async function handleAction(action) {
    if (!canCheckout()) return;
    await submitOrder(buildOrderPayload({ action }));

    if (action === "kitchen" || action === "kot") {
      const table = tables.find((t) => t._id === tableId);
      printHtml(
        buildKotHtml({
          orderNumber: `Order-${Date.now().toString().slice(-6)}`,
          table: table?.number,
          orderType,
          items: cart.map((line) => ({ name: line.name, qty: line.qty, notes: line.notes })),
          notes: orderNotes,
        })
      );
    }
    if (action === "bill") {
      printHtml(
        buildInvoiceHtml({
          restaurantName,
          fssai,
          gstin: applyGst ? gstin : "",
          cgstPercent: applyGst ? cgstPercent : undefined,
          sgstPercent: applyGst ? sgstPercent : undefined,
          igstPercent: applyGst ? igstPercent : undefined,
          invoiceNumber: `Bill-${Date.now().toString().slice(-6)}`,
          items: cart.map((line) => ({ name: line.name, qty: line.qty })),
          subtotal,
          discountAmount: combinedDiscountAmount,
          taxAmount,
          total,
        })
      );
    }

    const messages = {
      save: "Order saved.",
      hold: "Order put on hold.",
      kitchen: "Order sent to kitchen.",
      kot: "KOT printed.",
      bill: "Bill printed.",
    };
    setStatus(messages[action] ?? "Done.");
  }

  function openSettle() {
    if (!canCheckout()) return;
    setSettleMethod("cash");
    setCustomerPaid("");
    setSettleTip("0");
    setSplitCash("");
    setSplitUpi("");
    setUseLoyalty(false);
    setUseWallet(false);
    setShowSettle(true);
  }

  function resetCart() {
    setCart([]);
    setTableId("");
    setCustomerId("");
    setOrderNotes("");
    setDiscountPercent(0);
    setComplimentary(false);
    setSalesReturn(false);
    setUseLoyalty(false);
    setUseWallet(false);
  }

  async function handleSettle() {
    if (settleMethod === "split" && Number(splitCash || 0) + Number(splitUpi || 0) !== amountToCollect) {
      setStatus("Split amounts must add up to the amount to collect.");
      return;
    }
    setSettling(true);
    try {
      const created = await submitOrder(buildOrderPayload({ action: "save" }));
      const invoice = await completePayment(created._id, {
        subtotal,
        discountAmount: combinedDiscountAmount,
        serviceChargeAmount: 0,
        taxAmount,
        total,
        method: settleMethod,
        tipAmount: Number(settleTip) || 0,
        redeemPoints: loyaltyApplied,
        walletAmountUsed: walletApplied,
      });
      printHtml(
        buildInvoiceHtml({
          restaurantName,
          fssai,
          gstin: applyGst ? gstin : "",
          cgstPercent: applyGst ? cgstPercent : undefined,
          sgstPercent: applyGst ? sgstPercent : undefined,
          igstPercent: applyGst ? igstPercent : undefined,
          invoiceNumber: invoice.invoiceNumber,
          items: cart.map((line) => ({ name: line.name, qty: line.qty })),
          subtotal,
          discountAmount: combinedDiscountAmount,
          taxAmount,
          total,
          method: settleMethod,
        })
      );
      setShowSettle(false);
      resetCart();
      setStatus(settleMethod === "due" ? "Bill saved — payment due." : "Payment completed.");
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Could not complete payment");
    } finally {
      setSettling(false);
    }
  }

  // Complimentary (comp) and Sales Return skip the payment-type step
  // entirely — no money actually changes hands, so the order is saved and
  // settled with a zero (comp) or negative (return) amount straight away.
  async function handleSpecialSettle() {
    if (!canCheckout()) return;
    setSettling(true);
    try {
      const signedTotal = complimentary ? 0 : -total;
      const method = complimentary ? "complimentary" : "sales_return";
      const created = await submitOrder(buildOrderPayload({ action: "save", total: signedTotal }));
      const invoice = await completePayment(created._id, {
        subtotal,
        discountAmount: combinedDiscountAmount,
        serviceChargeAmount: 0,
        taxAmount,
        total: signedTotal,
        method,
        tipAmount: 0,
      });
      printHtml(
        buildInvoiceHtml({
          restaurantName,
          fssai,
          gstin: applyGst ? gstin : "",
          cgstPercent: applyGst ? cgstPercent : undefined,
          sgstPercent: applyGst ? sgstPercent : undefined,
          igstPercent: applyGst ? igstPercent : undefined,
          invoiceNumber: invoice.invoiceNumber,
          items: cart.map((line) => ({ name: line.name, qty: line.qty })),
          subtotal,
          discountAmount: combinedDiscountAmount,
          taxAmount,
          total: signedTotal,
          method,
        })
      );
      resetCart();
      setStatus(complimentary ? "Order saved as complimentary." : "Sales return recorded.");
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Could not save order");
    } finally {
      setSettling(false);
    }
  }

  function handleCancel() {
    resetCart();
    setStatus("Order cancelled.");
  }

  return (
    <div className="flex h-full">
      {/* Menu / product selection */}
      <div className="flex flex-1 flex-col overflow-hidden border-r border-(--color-border)">
        <div className="flex items-center gap-3 border-b border-(--color-border) px-6 py-4">
          {ORDER_TYPES.map(({ key, labelKey, icon: Icon }) => (
            <button
              key={key}
              type="button"
              onClick={() => setOrderType(key)}
              className={`flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm transition-colors ${
                orderType === key
                  ? "border-(--color-accent) bg-(--color-accent)/10 font-medium text-(--color-accent)"
                  : "border-(--color-border) text-(--color-text-muted) hover:bg-black/5 dark:hover:bg-white/10"
              }`}
            >
              <Icon size={16} strokeWidth={1.8} />
              {t(labelKey)}
            </button>
          ))}

          <div className="relative ml-auto w-64">
            <Search01Icon
              size={16}
              strokeWidth={1.8}
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-(--color-text-muted)"
            />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("pos.searchItems")}
              className="w-full rounded-md border border-(--color-border) bg-transparent py-1.5 pl-8 pr-3 text-sm outline-none focus:border-(--color-accent)"
            />
          </div>
        </div>

        <div className="flex gap-2 overflow-x-auto border-b border-(--color-border) px-6 py-3">
          {categories.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setActiveCategory(c)}
              className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                activeCategory === c
                  ? "bg-(--color-accent) text-white"
                  : "bg-black/5 text-(--color-text-muted) hover:bg-black/10 dark:bg-white/10"
              }`}
            >
              {c}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {itemsLoading &&
              Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="flex animate-pulse gap-3 rounded-xl border border-(--color-border) p-3">
                  <div className="h-28 w-28 shrink-0 rounded-md bg-black/5 dark:bg-white/10" />
                  <div className="flex min-w-0 flex-1 flex-col justify-center gap-2">
                    <div className="h-4 w-3/4 rounded bg-black/5 dark:bg-white/10" />
                    <div className="h-3 w-1/3 rounded bg-black/5 dark:bg-white/10" />
                  </div>
                </div>
              ))}
            {!itemsLoading &&
              items.map((item) => (
                <div
                  key={item._id}
                  role="button"
                  tabIndex={item.available ? 0 : -1}
                  aria-disabled={!item.available}
                  onClick={() => openConfigure(item)}
                  onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && openConfigure(item)}
                  className={`relative flex gap-3 rounded-xl border p-3 text-left transition-colors ${
                    item.available
                      ? "cursor-pointer border-(--color-border) hover:border-(--color-accent)"
                      : "cursor-not-allowed border-(--color-border) opacity-50"
                  }`}
                >
                  {isPhotoUrl(item.image) ? (
                    <img src={item.image} alt={item.name} className="h-28 w-28 shrink-0 rounded-md object-cover" />
                  ) : (
                    <span className="flex h-28 w-28 shrink-0 items-center justify-center rounded-md bg-black/5 text-5xl dark:bg-white/10">
                      {item.image}
                    </span>
                  )}
                  <div className="flex min-w-0 flex-1 flex-col justify-center">
                    <div className="flex items-center gap-1.5">
                      <VegBadge isVeg={item.isVeg} size={12} />
                      <span className="truncate text-base font-medium">{item.name}</span>
                    </div>
                    <div className="mt-1 text-xs text-(--color-text-muted)">
                      {item.variants.length > 0
                        ? `From ${formatCurrency(Math.min(...item.variants.map((v) => v.price)))}`
                        : formatCurrency(item.price)}
                    </div>
                    {!item.available && (
                      <div className="mt-1 text-[10px] font-medium text-red-500">Out of Stock</div>
                    )}
                  </div>
                  {item.available && (
                    <button
                      type="button"
                      onClick={(e) => quickAddToCart(item, e)}
                      title="Add to cart"
                      className="absolute bottom-2 right-2 flex h-7 w-7 items-center justify-center rounded-full bg-(--color-accent) text-white shadow-sm transition-transform hover:scale-105"
                    >
                      <PlusSignIcon size={15} strokeWidth={2} />
                    </button>
                  )}
                </div>
              ))}
            {!itemsLoading && items.length === 0 && (
              <div className="col-span-full py-8 text-center text-sm text-(--color-text-muted)">
                No items found.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Cart / order panel */}
      <div className="flex w-96 shrink-0 flex-col overflow-hidden">
        {configuring ? (
          <div className="flex flex-1 flex-col overflow-y-auto p-5">
            <h2 className="text-sm font-semibold">{configuring.item.name}</h2>

            {configuring.item.variants.length > 0 && (
              <div className="mt-4">
                <div className="text-xs font-medium text-(--color-text-muted)">Variant</div>
                <div className="mt-2 flex flex-col gap-1.5">
                  {configuring.item.variants.map((v) => (
                    <button
                      key={v.name}
                      type="button"
                      onClick={() => setConfiguring((c) => ({ ...c, variant: v }))}
                      className={`flex items-center justify-between rounded-md border px-3 py-1.5 text-sm ${
                        configuring.variant?.name === v.name
                          ? "border-(--color-accent) bg-(--color-accent)/10"
                          : "border-(--color-border)"
                      }`}
                    >
                      <span>{v.name}</span>
                      <span className="tabular-nums text-(--color-text-muted)">{formatCurrency(v.price)}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {configuring.item.addons.length > 0 && (
              <div className="mt-4">
                <div className="text-xs font-medium text-(--color-text-muted)">Add-ons</div>
                <div className="mt-2 flex flex-col gap-1.5">
                  {configuring.item.addons.map((a) => {
                    const active = configuring.addons.some((x) => x.name === a.name);
                    return (
                      <button
                        key={a.name}
                        type="button"
                        onClick={() => toggleAddon(a)}
                        className={`flex items-center justify-between rounded-md border px-3 py-1.5 text-sm ${
                          active ? "border-(--color-accent) bg-(--color-accent)/10" : "border-(--color-border)"
                        }`}
                      >
                        <span>{a.name}</span>
                        <span className="tabular-nums text-(--color-text-muted)">+{formatCurrency(a.price)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="mt-4">
              <div className="text-xs font-medium text-(--color-text-muted)">Quantity</div>
              <div className="mt-2 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setConfiguring((c) => ({ ...c, qty: Math.max(1, c.qty - 1) }))}
                  className="flex h-7 w-7 items-center justify-center rounded-md border border-(--color-border)"
                >
                  <MinusSignIcon size={14} strokeWidth={1.8} />
                </button>
                <span className="w-6 text-center tabular-nums">{configuring.qty}</span>
                <button
                  type="button"
                  onClick={() => setConfiguring((c) => ({ ...c, qty: c.qty + 1 }))}
                  className="flex h-7 w-7 items-center justify-center rounded-md border border-(--color-border)"
                >
                  <Add01Icon size={14} strokeWidth={1.8} />
                </button>
              </div>
            </div>

            <div className="relative mt-4">
              <div className="text-xs font-medium text-(--color-text-muted)">Special Instructions</div>
              <textarea
                value={configuring.notes}
                onChange={(e) => {
                  setConfiguring((c) => ({ ...c, notes: e.target.value }));
                  setShowPresetSuggestions(true);
                }}
                onFocus={() => setShowPresetSuggestions(true)}
                onBlur={() => setTimeout(() => setShowPresetSuggestions(false), 150)}
                placeholder="e.g. less spicy, no onions…"
                rows={2}
                className="mt-2 w-full resize-none rounded-md border border-(--color-border) bg-transparent p-2 text-sm outline-none focus:border-(--color-accent)"
              />
              {showPresetSuggestions &&
                orderPreferences.filter((p) => p.toLowerCase().includes(configuring.notes.trim().toLowerCase()))
                  .length > 0 && (
                  <div className="absolute z-10 mt-1 max-h-40 w-full overflow-y-auto rounded-md border border-(--color-border) bg-(--color-canvas) shadow-lg">
                    {orderPreferences
                      .filter((p) => p.toLowerCase().includes(configuring.notes.trim().toLowerCase()))
                      .map((p) => (
                        <button
                          key={p}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            setConfiguring((c) => ({ ...c, notes: p }));
                            setShowPresetSuggestions(false);
                          }}
                          className="block w-full px-3 py-1.5 text-left text-sm transition-colors hover:bg-black/5 dark:hover:bg-white/10"
                        >
                          {p}
                        </button>
                      ))}
                  </div>
                )}
            </div>

            <div className="mt-auto flex gap-2 pt-5">
              <button
                type="button"
                onClick={() => setConfiguring(null)}
                className="flex-1 rounded-md border border-(--color-border) py-2 text-sm"
              >
                {t("pos.cancel")}
              </button>
              <button
                type="button"
                onClick={addConfiguredToCart}
                className="flex-1 rounded-md bg-(--color-accent) py-2 text-sm font-medium text-white"
              >
                {configuring.editingLineId ? "Save Changes" : "Add to Cart"}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-1 flex-col overflow-y-auto p-5">
            {orderType === "dine-in" && (
              <div>
                <div className="flex items-center gap-1.5 text-xs font-medium text-(--color-text-muted)">
                  <RestaurantTableIcon size={14} strokeWidth={1.8} />
                  Table
                </div>
                <div className="mt-2 grid grid-cols-3 gap-1.5">
                  {tables.map((t) => (
                    <button
                      key={t._id}
                      type="button"
                      disabled={t.status !== "available" && t._id !== tableId}
                      onClick={() => setTableId(t._id)}
                      className={`rounded-md border px-2 py-1.5 text-xs ${
                        tableId === t._id
                          ? "border-(--color-accent) bg-(--color-accent)/10 font-medium"
                          : t.status === "available"
                            ? "border-(--color-border)"
                            : "cursor-not-allowed border-(--color-border) opacity-40"
                      }`}
                    >
                      {t.number}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-medium text-(--color-text-muted)">
                  <UserIcon size={14} strokeWidth={1.8} />
                  Customer
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddCustomer((v) => !v)}
                  className="flex items-center gap-1 text-xs font-medium text-(--color-accent)"
                >
                  <PlusSignIcon size={12} strokeWidth={1.8} />
                  Add Customer
                </button>
              </div>

              {showAddCustomer ? (
                <div className="mt-2 flex flex-col gap-2 rounded-md border border-(--color-border) p-2.5">
                  <input
                    value={newCustomerPhone}
                    onChange={(e) => setNewCustomerPhone(e.target.value)}
                    placeholder="Phone number"
                    autoFocus
                    className="w-full rounded-md border border-(--color-border) bg-transparent p-2 text-sm outline-none focus:border-(--color-accent)"
                  />
                  <input
                    value={newCustomerName}
                    onChange={(e) => setNewCustomerName(e.target.value)}
                    placeholder="Name (optional)"
                    className="w-full rounded-md border border-(--color-border) bg-transparent p-2 text-sm outline-none focus:border-(--color-accent)"
                  />
                  {addCustomerError && <p className="text-xs text-red-500">{addCustomerError}</p>}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setShowAddCustomer(false)}
                      className="flex-1 rounded-md border border-(--color-border) py-1.5 text-xs"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleAddCustomer}
                      disabled={addingCustomer}
                      className="flex-1 rounded-md bg-(--color-accent) py-1.5 text-xs font-medium text-white disabled:opacity-50"
                    >
                      {addingCustomer ? "Saving…" : "Save"}
                    </button>
                  </div>
                </div>
              ) : (
                <select
                  value={customerId}
                  onChange={(e) => setCustomerId(e.target.value)}
                  className="mt-2 w-full rounded-md border border-(--color-border) bg-transparent p-2 text-sm outline-none focus:border-(--color-accent)"
                >
                  <option value="">Walk-in Customer</option>
                  {customers.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="mt-5 flex-1">
              <div className="text-xs font-medium text-(--color-text-muted)">{t("pos.cart")} ({cart.length})</div>
              <div className="mt-2 flex flex-col gap-2">
                {cart.length === 0 && (
                  <div className="rounded-md border border-dashed border-(--color-border) py-6 text-center text-xs text-(--color-text-muted)">
                    {t("pos.noItemsYet")}
                  </div>
                )}
                {cart.map((line) => (
                  <div key={line.id} className="rounded-md border border-(--color-border) p-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-medium">{line.name}</div>
                        {line.addons.length > 0 && (
                          <div className="text-[11px] text-(--color-text-muted)">
                            + {line.addons.map((a) => a.name).join(", ")}
                          </div>
                        )}
                        {line.notes && (
                          <div className="mt-0.5 flex items-center gap-1 text-[11px] text-(--color-text-muted)">
                            <StickyNote01Icon size={11} strokeWidth={1.8} />
                            {line.notes}
                          </div>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-0.5">
                        {!line.isFreeOffer &&
                          ((allItemsById[line.itemId]?.variants.length ?? 0) > 0 ||
                            (allItemsById[line.itemId]?.addons.length ?? 0) > 0) && (
                            <button
                              type="button"
                              onClick={() => {
                                const item = allItemsById[line.itemId];
                                if (item) openConfigure(item, line);
                              }}
                              title="Edit variant / add-ons"
                              className="flex h-6 w-6 items-center justify-center rounded-md text-(--color-text-muted) transition-colors hover:bg-black/5 hover:text-(--color-text) dark:hover:bg-white/10"
                            >
                              <Edit02Icon size={13} strokeWidth={1.8} />
                            </button>
                          )}
                        <button
                          type="button"
                          onClick={() => removeLine(line.id)}
                          className="flex h-6 w-6 items-center justify-center rounded-md text-(--color-text-muted) transition-colors hover:bg-red-500/10 hover:text-red-500"
                        >
                          <Delete02Icon size={14} strokeWidth={1.8} />
                        </button>
                      </div>
                    </div>
                    <div className="mt-2 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => updateQty(line.id, -1)}
                          className="flex h-6 w-6 items-center justify-center rounded border border-(--color-border)"
                        >
                          <MinusSignIcon size={12} strokeWidth={1.8} />
                        </button>
                        <span className="w-4 text-center text-xs tabular-nums">{line.qty}</span>
                        <button
                          type="button"
                          onClick={() => updateQty(line.id, 1)}
                          className="flex h-6 w-6 items-center justify-center rounded border border-(--color-border)"
                        >
                          <Add01Icon size={12} strokeWidth={1.8} />
                        </button>
                      </div>
                      <div className="text-sm tabular-nums">{formatCurrency(lineTotal(line))}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {(eligibleOfferDiscounts.length > 0 || freebieSuggestions.length > 0) && (
              <div className="mt-3 flex flex-col gap-1.5 rounded-md border border-(--color-accent)/30 bg-(--color-accent)/5 p-2.5 text-xs">
                {eligibleOfferDiscounts.map((d) => (
                  <label key={d.offer._id} className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={!excludedOfferIds.has(d.offer._id)}
                        onChange={() => toggleOfferExcluded(d.offer._id)}
                      />
                      {d.description}
                    </span>
                    <span className="tabular-nums text-(--color-accent)">-{formatCurrency(d.discountAmount)}</span>
                  </label>
                ))}
                {freebieSuggestions.map((o) => (
                  <div key={o._id} className="flex items-center justify-between gap-2">
                    <span>
                      🎁 {o.name} — free {allItemsById[o.freeItemId]?.name ?? "item"}
                    </span>
                    <button
                      type="button"
                      onClick={() => addFreebieToCart(o)}
                      className="shrink-0 rounded-md bg-(--color-accent) px-2 py-1 text-[11px] font-medium text-white"
                    >
                      Add free
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-4">
              <textarea
                value={orderNotes}
                onChange={(e) => setOrderNotes(e.target.value)}
                placeholder={t("pos.orderNotes")}
                rows={1}
                className="w-full resize-none rounded-md border border-(--color-border) bg-transparent p-2 text-sm outline-none focus:border-(--color-accent)"
              />
            </div>

            <div className="mt-4 flex items-center justify-between text-sm">
              <span className="text-(--color-text-muted)">{t("pos.discount")}</span>
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={discountPercent}
                  onChange={(e) => setDiscountPercent(Math.min(100, Math.max(0, Number(e.target.value))))}
                  className="w-14 rounded-md border border-(--color-border) bg-transparent px-2 py-1 text-right text-sm outline-none focus:border-(--color-accent)"
                />
                <span className="text-(--color-text-muted)">%</span>
              </div>
            </div>

            <div className="mt-3 flex items-center gap-4 text-sm">
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={complimentary}
                  onChange={(e) => {
                    setComplimentary(e.target.checked);
                    if (e.target.checked) setSalesReturn(false);
                  }}
                />
                Complimentary
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={salesReturn}
                  onChange={(e) => {
                    setSalesReturn(e.target.checked);
                    if (e.target.checked) setComplimentary(false);
                  }}
                />
                Sales Return
              </label>
            </div>

            <div className="mt-3 space-y-1 border-t border-(--color-border) pt-3 text-sm">
              <div className="flex justify-between text-(--color-text-muted)">
                <span>{t("pos.subtotal")}</span>
                <span className="tabular-nums">{formatCurrency(subtotal)}</span>
              </div>
              <div className="flex justify-between text-(--color-text-muted)">
                <span>{t("pos.discount")}</span>
                <span className="tabular-nums">-{formatCurrency(discountAmount)}</span>
              </div>
              {offerDiscountAmount > 0 && (
                <div className="flex justify-between text-(--color-text-muted)">
                  <span>Offers</span>
                  <span className="tabular-nums">-{formatCurrency(offerDiscountAmount)}</span>
                </div>
              )}
              {taxAmount > 0 && (
                <div className="flex justify-between text-(--color-text-muted)">
                  <span>{`Tax (${effectiveTaxPercent}%)`}</span>
                  <span className="tabular-nums">{formatCurrency(taxAmount)}</span>
                </div>
              )}
              <div className="flex justify-between text-base font-semibold">
                <span>Total</span>
                <span className="tabular-nums">{formatCurrency(total)}</span>
              </div>
            </div>

            {status && (
              <div className="mt-3 rounded-md bg-(--color-accent)/10 px-3 py-2 text-xs text-(--color-accent)">
                {status}
              </div>
            )}

            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleAction("save")}
                className="rounded-md border border-(--color-border) py-2 text-xs font-medium"
              >
                {t("pos.saveOrder")}
              </button>
              <button
                type="button"
                onClick={() => handleAction("hold")}
                className="flex items-center justify-center gap-1 rounded-md border border-(--color-border) py-2 text-xs font-medium"
              >
                <PauseIcon size={13} strokeWidth={1.8} />
                {t("pos.hold")}
              </button>
              <button
                type="button"
                onClick={() => handleAction("kitchen")}
                className="flex items-center justify-center gap-1 rounded-md border border-(--color-border) py-2 text-xs font-medium"
              >
                <SentIcon size={13} strokeWidth={1.8} />
                {t("pos.sendToKitchen")}
              </button>
              <button
                type="button"
                onClick={() => handleAction("kot")}
                className="flex items-center justify-center gap-1 rounded-md border border-(--color-border) py-2 text-xs font-medium"
              >
                <PrinterIcon size={13} strokeWidth={1.8} />
                {t("pos.printKot")}
              </button>
              <button
                type="button"
                onClick={() => handleAction("bill")}
                className="flex items-center justify-center gap-1 rounded-md border border-(--color-border) py-2 text-xs font-medium"
              >
                <PrinterIcon size={13} strokeWidth={1.8} />
                {t("pos.printBill")}
              </button>
              <button
                type="button"
                onClick={handleCancel}
                className="flex items-center justify-center gap-1 rounded-md border border-(--color-border) py-2 text-xs font-medium text-red-500"
              >
                <Cancel01Icon size={13} strokeWidth={1.8} />
                {t("pos.cancel")}
              </button>
              <button
                type="button"
                onClick={complimentary || salesReturn ? handleSpecialSettle : openSettle}
                disabled={settling}
                className="col-span-2 flex items-center justify-center gap-1.5 rounded-md bg-(--color-accent) py-2.5 text-sm font-medium text-white disabled:opacity-50"
              >
                <CreditCardIcon size={15} strokeWidth={1.8} />
                {complimentary
                  ? "Save Complimentary Order"
                  : salesReturn
                  ? "Save Sales Return"
                  : t("pos.completePayment")}
              </button>
            </div>
          </div>
        )}
      </div>

      {showSettle && (
        <div
          className="fixed inset-0 z-20 flex items-center justify-center bg-black/30 p-4"
          onClick={() => !settling && setShowSettle(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-xl border border-(--color-border) bg-(--color-canvas) p-5"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">Settle & Save — {formatCurrency(amountToCollect)}</h2>
              <button
                type="button"
                onClick={() => setShowSettle(false)}
                disabled={settling}
                className="flex h-7 w-7 items-center justify-center rounded-md text-(--color-text-muted) transition-colors hover:bg-black/5 hover:text-(--color-text) disabled:opacity-50 dark:hover:bg-white/10"
              >
                <Cancel01Icon size={16} strokeWidth={1.8} />
              </button>
            </div>
            {(loyaltyApplied > 0 || walletApplied > 0) && (
              <p className="mt-1 text-xs text-(--color-text-muted)">
                Bill total {formatCurrency(total)} − {loyaltyApplied > 0 && `Loyalty ${formatCurrency(loyaltyApplied)}`}
                {loyaltyApplied > 0 && walletApplied > 0 && " − "}
                {walletApplied > 0 && `Wallet ${formatCurrency(walletApplied)}`}
              </p>
            )}

            {selectedCustomer && (selectedCustomer.loyaltyPoints > 0 || selectedCustomer.walletBalance > 0) && (
              <div className="mt-4 flex flex-col gap-2">
                {selectedCustomer.loyaltyPoints > 0 && (
                  <label className="flex items-center justify-between rounded-md border border-(--color-border) px-3 py-2 text-sm">
                    <span className="flex items-center gap-2">
                      <input type="checkbox" checked={useLoyalty} onChange={(e) => setUseLoyalty(e.target.checked)} />
                      Use Loyalty Points
                    </span>
                    <span className="text-xs text-(--color-text-muted)">{selectedCustomer.loyaltyPoints} pts available</span>
                  </label>
                )}
                {selectedCustomer.walletBalance > 0 && (
                  <label className="flex items-center justify-between rounded-md border border-(--color-border) px-3 py-2 text-sm">
                    <span className="flex items-center gap-2">
                      <input type="checkbox" checked={useWallet} onChange={(e) => setUseWallet(e.target.checked)} />
                      Use Virtual Wallet
                    </span>
                    <span className="text-xs text-(--color-text-muted)">
                      {formatCurrency(selectedCustomer.walletBalance)} available
                    </span>
                  </label>
                )}
              </div>
            )}

            {amountToCollect === 0 ? (
              <div className="mt-4 rounded-md bg-emerald-500/10 px-3 py-2 text-xs text-emerald-600 dark:text-emerald-400">
                Fully covered by Loyalty/Wallet — no additional payment needed.
              </div>
            ) : (
              <>
                <div className="mt-4 text-xs font-medium text-(--color-text-muted)">Payment Type</div>
                <div className="mt-2 grid grid-cols-3 gap-1.5">
                  {SETTLE_METHODS.map(({ key, label }) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSettleMethod(key)}
                      className={`rounded-md border py-2 text-xs font-medium transition-colors ${
                        settleMethod === key
                          ? "border-(--color-accent) bg-(--color-accent)/10 text-(--color-accent)"
                          : "border-(--color-border) text-(--color-text-muted)"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </>
            )}

            {amountToCollect > 0 && settleMethod === "cash" && (
              <div className="mt-4">
                <label className="text-xs text-(--color-text-muted)">Customer Paid</label>
                <input
                  type="number"
                  min={0}
                  value={customerPaid}
                  onChange={(e) => setCustomerPaid(e.target.value)}
                  placeholder={String(amountToCollect)}
                  className="mt-1 w-full rounded-md border border-(--color-border) bg-transparent p-2 text-sm outline-none focus:border-(--color-accent)"
                />
                {customerPaid !== "" && (
                  <div className="mt-2 flex items-center justify-between text-sm">
                    <span className="text-(--color-text-muted)">Return to Customer</span>
                    <span
                      className={`font-semibold tabular-nums ${
                        Number(customerPaid) < amountToCollect ? "text-red-500" : ""
                      }`}
                    >
                      {formatCurrency(Math.max(0, Number(customerPaid) - amountToCollect))}
                    </span>
                  </div>
                )}
              </div>
            )}

            {amountToCollect > 0 && settleMethod === "split" && (
              <div className="mt-4 flex items-center gap-2">
                <div className="flex-1">
                  <label className="text-xs text-(--color-text-muted)">Cash</label>
                  <input
                    type="number"
                    min={0}
                    value={splitCash}
                    onChange={(e) => setSplitCash(e.target.value)}
                    className="mt-1 w-full rounded-md border border-(--color-border) bg-transparent p-2 text-sm outline-none focus:border-(--color-accent)"
                  />
                </div>
                <div className="flex-1">
                  <label className="text-xs text-(--color-text-muted)">UPI</label>
                  <input
                    type="number"
                    min={0}
                    value={splitUpi}
                    onChange={(e) => setSplitUpi(e.target.value)}
                    className="mt-1 w-full rounded-md border border-(--color-border) bg-transparent p-2 text-sm outline-none focus:border-(--color-accent)"
                  />
                </div>
              </div>
            )}
            {settleMethod === "split" && Number(splitCash || 0) + Number(splitUpi || 0) !== amountToCollect && (
              <p className="mt-1 text-xs text-red-500">Split amounts must add up to {formatCurrency(amountToCollect)}.</p>
            )}

            <div className="mt-4 flex items-center justify-between text-sm">
              <span className="text-(--color-text-muted)">Tip</span>
              <div className="flex items-center gap-1">
                <span className="text-(--color-text-muted)">₹</span>
                <input
                  type="number"
                  min={0}
                  value={settleTip}
                  onChange={(e) => setSettleTip(e.target.value)}
                  className="w-20 rounded-md border border-(--color-border) bg-transparent px-2 py-1 text-right text-sm outline-none focus:border-(--color-accent)"
                />
              </div>
            </div>

            {settleMethod === "due" && (
              <div className="mt-3 rounded-md bg-amber-500/10 px-3 py-2 text-xs text-amber-600 dark:text-amber-400">
                Bill will be saved as due — payment pending, order still counts as served.
              </div>
            )}

            <div className="mt-5 flex gap-2">
              <button
                type="button"
                onClick={() => setShowSettle(false)}
                disabled={settling}
                className="flex-1 rounded-md border border-(--color-border) py-2 text-sm font-medium disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSettle}
                disabled={
                  settling ||
                  (settleMethod === "split" && Number(splitCash || 0) + Number(splitUpi || 0) !== amountToCollect)
                }
                className="flex-1 rounded-md bg-(--color-accent) py-2 text-sm font-medium text-white disabled:opacity-50"
              >
                {settling ? "Settling…" : "Settle & Save"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
