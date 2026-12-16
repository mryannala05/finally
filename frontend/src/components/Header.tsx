import { DASH, money, signedMoney, tone } from "@/lib/format";
import type { ConnectionState } from "@/lib/usePriceStream";
import type { Portfolio } from "@/lib/types";

const DOT: Record<ConnectionState, [string, string]> = {
  connected: ["bg-up", "Live"],
  reconnecting: ["bg-accent", "Reconnecting"],
  disconnected: ["bg-down", "Disconnected"],
};

function Figure({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline gap-2">
      <dt className="text-muted">{label}</dt>
      <dd className="num text-base font-medium">{children}</dd>
    </div>
  );
}

interface Props {
  portfolio: Portfolio | null;
  status: ConnectionState;
  chatOpen: boolean;
  onOpenChat: () => void;
}

export default function Header({ portfolio, status, chatOpen, onOpenChat }: Props) {
  const [color, label] = DOT[status];
  return (
    <header className="flex min-h-11 flex-wrap items-center gap-x-8 gap-y-1 border-b-2 border-accent bg-panel px-4 py-1">
      <h1 className="text-xl font-semibold tracking-tight">
        Fin<span className="text-accent">Ally</span>
      </h1>
      <dl className="flex flex-wrap items-baseline gap-x-8">
        <Figure label="Portfolio value">
          <span data-testid="total-value">{money(portfolio?.total_value)}</span>
        </Figure>
        <Figure label="Cash">
          <span data-testid="cash-balance">{money(portfolio?.cash_balance)}</span>
        </Figure>
        <Figure label="Unrealized P&L">
          <span className={tone(portfolio?.unrealized_pnl)}>
            {portfolio ? signedMoney(portfolio.unrealized_pnl) : DASH}
          </span>
        </Figure>
      </dl>
      <div className="ml-auto flex items-center gap-4">
        <span data-testid="connection-status" data-state={status} role="status" className="flex items-center gap-1.5 text-xs text-muted">
          <span className={`size-2 rounded-full ${color}`} />
          {label}
        </span>
        {!chatOpen && (
          <button type="button" onClick={onOpenChat} className="btn-submit">
            Open chat
          </button>
        )}
      </div>
    </header>
  );
}
