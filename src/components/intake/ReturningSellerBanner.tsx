import { useQuery } from '@tanstack/react-query';
import type { Customer } from '@/types/scrap';
import { apiRequest } from '@/services/apiClient';
import type { CustomerHistory } from './RepeatCustomerReview';

export function ReturningSellerBanner({ customer }: { customer: Customer | null }) {
  const history = useQuery({
    queryKey: ['customer-intake-history', customer?.id],
    enabled: !!customer,
    queryFn: () => apiRequest<CustomerHistory>(`/api/customers/${encodeURIComponent(customer!.id)}/history`),
    staleTime: 30_000,
  });
  if (!customer) return null;
  return <div data-testid="returning-seller-banner" className="rounded-xl border border-emerald-700 bg-emerald-950/70 px-3 py-2 text-xs text-emerald-100">
    <p className="font-bold">Returning seller: {customer.fullName}</p>
    <p className="mt-0.5 text-emerald-200/90">Saved ID details were filled in. History is loading in the background and does not hold up intake.</p>
    {history.data?.previousTicket && <p className="mt-1 text-emerald-200/80">Last ticket #{history.data.previousTicket.id} · {new Date(history.data.previousTicket.createdAt).toLocaleDateString()}</p>}
  </div>;
}
