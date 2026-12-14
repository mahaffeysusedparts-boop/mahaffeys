import { useQuery } from '@tanstack/react-query';
import { yardCloseoutService } from '@/services/yardCloseoutService';
import { downloadCsv } from '@/utils/exportUtils';
import { formatBusinessDate } from '@/utils/yardCloseout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Download } from 'lucide-react';

const money = (value: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number.isFinite(value) ? value : 0);

export function TrueProfitPanel({ from, to }: { from: string; to: string }) {
  const report = useQuery({ queryKey: ['true-profit', from, to], queryFn: () => yardCloseoutService.trueProfit({ from, to }) });
  const totals = report.data?.totals;
  const cards = totals ? [
    ['Money in', money(totals.moneyIn), 'Junkyard sales + Copart net + mill settlements'],
    ['Money out', money(totals.moneyOut), `Scale payouts · ${money(totals.scalePayouts.cash)} cash · ${money(totals.scalePayouts.check)} check`],
    ['True profit', money(totals.profit), 'Money in − scale payouts'],
    ['Customers', String(totals.customers), totals.averageSpentPerCustomer == null ? 'Average spent needs a customer count' : `${money(totals.averageSpentPerCustomer)} average spent`],
  ] : [];

  return (
    <section className="space-y-4" aria-label="True profit">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-lg font-black">True profit</h2>
          <p className="text-xs text-slate-400">
            {report.data ? `${formatBusinessDate(report.data.from)} through ${formatBusinessDate(report.data.to)}` : 'Eastern calendar days for the selected range.'}
            {' '}Money in is junkyard sales from End of Day, Copart net (sale price − Copart charges − tow), and mill settlements. Money out is scale payouts.
          </p>
        </div>
        <Button
          variant="outline"
          className="border-slate-700 text-xs"
          disabled={!report.data}
          onClick={() => report.data && downloadCsv(`true-profit-${report.data.from}-to-${report.data.to}.csv`, report.data.days.map((day) => ({
            Date: day.date,
            'Junkyard sales': day.junkyardSalesEntered ? day.junkyardSales.toFixed(2) : 'Not entered',
            Customers: day.customers ?? '',
            'Average spent': day.averageSpentPerCustomer?.toFixed(2) ?? '',
            'Copart net': day.copartNet.toFixed(2),
            'Mill settlements': day.millPayments.toFixed(2),
            'Scale payouts': day.moneyOut.toFixed(2),
            'True profit': day.profit.toFixed(2),
          })))}
        >
          <Download className="mr-2 h-4 w-4" />True profit CSV
        </Button>
      </div>
      {report.isError && <p className="text-sm text-amber-200">{report.error instanceof Error ? report.error.message : 'True profit needs the yard server.'}</p>}
      {report.isLoading && <p className="text-sm text-slate-400">Loading true profit…</p>}
      {totals && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {cards.map(([label, value, detail]) => (
              <Card key={label} className="rounded-2xl border-slate-800 bg-slate-900">
                <CardContent className="p-4">
                  <p className="text-xs text-slate-400">{label}</p>
                  <p className={`mt-2 font-mono text-lg font-black ${label === 'True profit' && totals.profit < 0 ? 'text-rose-300' : ''}`}>{value}</p>
                  <p className="mt-1 text-[11px] text-slate-500">{detail}</p>
                </CardContent>
              </Card>
            ))}
          </div>
          <Card className="rounded-2xl border-slate-800 bg-slate-900">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Profit by day</CardTitle>
              <p className="text-xs text-slate-400">A day without an End of Day entry counts junkyard sales as $0 and leaves customers blank. Average spent is junkyard sales ÷ customers.</p>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader className="bg-slate-950/80">
                    <TableRow className="border-slate-800 text-xs hover:bg-slate-950">
                      {['Date', 'Junkyard sales', 'Customers', 'Avg spent', 'Copart net', 'Mill', 'Scale payouts', 'Profit'].map((heading) => (
                        <TableHead key={heading} className={heading === 'Date' ? 'text-slate-400' : 'text-right text-slate-400'}>{heading}</TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {report.data?.days.map((day) => (
                      <TableRow key={day.date} className="border-slate-800 text-xs font-mono hover:bg-slate-800/40">
                        <TableCell className="font-sans font-semibold text-white">{day.date}</TableCell>
                        <TableCell className="text-right text-slate-200">{day.junkyardSalesEntered ? money(day.junkyardSales) : 'Not entered'}</TableCell>
                        <TableCell className="text-right text-slate-300">{day.customers ?? '—'}</TableCell>
                        <TableCell className="text-right text-slate-300">{day.averageSpentPerCustomer == null ? '—' : money(day.averageSpentPerCustomer)}</TableCell>
                        <TableCell className="text-right text-slate-200">{money(day.copartNet)}</TableCell>
                        <TableCell className="text-right text-slate-200">{money(day.millPayments)}</TableCell>
                        <TableCell className="text-right text-amber-300">{money(day.moneyOut)}</TableCell>
                        <TableCell className={`text-right font-bold ${day.profit < 0 ? 'text-rose-300' : 'text-emerald-300'}`}>{money(day.profit)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </section>
  );
}
