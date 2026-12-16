import { money, percent, price, quantity, signedMoney, tone } from "@/lib/format";
import type { Position } from "@/lib/types";
import Panel from "./Panel";

const HEADINGS = ["Quantity", "Avg cost", "Price", "Value", "Unrealized P&L", "Change"];

interface Props {
  positions: Position[];
  onSelect: (ticker: string) => void;
}

export default function PositionsTable({ positions, onSelect }: Props) {
  return (
    <Panel title="Positions" aside={`${positions.length} open`} className="area-positions">
      <div className="scroll flex-1">
        <table className="w-full whitespace-nowrap">
          <thead className="sticky top-0 bg-panel text-xs text-muted">
            <tr className="border-b border-line">
              <th className="px-3 py-1 text-left font-medium">Ticker</th>
              {HEADINGS.map((h) => (
                <th key={h} className="px-3 py-1 text-right font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="num text-[13px]">
            {positions.map((p) => (
              <tr
                key={p.ticker}
                data-testid={`position-row-${p.ticker}`}
                onClick={() => onSelect(p.ticker)}
                className="cursor-pointer border-b border-line/60 text-right hover:bg-raised"
              >
                <td className="px-3 py-1 text-left font-sans text-sm font-semibold">{p.ticker}</td>
                <td className="px-3" data-testid={`position-quantity-${p.ticker}`}>
                  {quantity(p.quantity)}
                </td>
                <td className="px-3">{price(p.avg_cost)}</td>
                <td className="px-3">{price(p.current_price)}</td>
                <td className="px-3">{money(p.market_value)}</td>
                <td className={`px-3 ${tone(p.unrealized_pnl)}`}>{signedMoney(p.unrealized_pnl)}</td>
                <td className={`px-3 ${tone(p.unrealized_pnl_percent)}`}>{percent(p.unrealized_pnl_percent)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {positions.length === 0 && (
          <p className="p-3 text-muted">No open positions. Use the order bar or ask FinAlly to buy something.</p>
        )}
      </div>
    </Panel>
  );
}
