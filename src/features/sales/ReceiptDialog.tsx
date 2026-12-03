import type { Sale, StoreSettings } from "../../lib/api";
import { Modal } from "../../components/Modal";
import { Receipt } from "../../components/Receipt";
import { peso } from "../../lib/format";

type Props = { sale: Sale; store: StoreSettings | null; onClose: () => void; closeLabel?: string; title?: string };

/** Shows a receipt after a sale (or from Reports, with its own title) with Print. */
export function ReceiptDialog({ sale, store, onClose, closeLabel = "Close", title }: Props) {
  return (
    <Modal title={title ?? (sale.changeCents > 0 ? `Change ${peso(sale.changeCents)}` : "Sale complete")} onClose={onClose}>
      <div className="receipt-wrap print-area">
        <Receipt sale={sale} store={store} />
      </div>
      <div className="dialog__actions">
        <button className="btn btn--link" onClick={() => window.print()}>
          Print
        </button>
        <button className="btn btn--primary" onClick={onClose} autoFocus>
          {closeLabel}
        </button>
      </div>
    </Modal>
  );
}
