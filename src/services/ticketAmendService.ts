import { apiRequest } from './apiClient';
import { sharedStorage } from './sharedStorage';
import { storageService } from './storageService';
import type { Ticket, TicketAdminEdit, TicketPayoutSettlement } from '@/types/scrap';
import type { TicketAmendInput } from '@/utils/ticketAmend';

function cacheTicket(ticket: Ticket) {
  sharedStorage.applyServerValue('mahaffeys_tickets', [...storageService.getTickets().filter((row) => row.id !== ticket.id), ticket]);
  return ticket;
}

export const ticketAmendService = {
  amend: async (ticket: Ticket, input: TicketAmendInput) => {
    const saved = await apiRequest<Ticket>(`/api/tickets/${encodeURIComponent(ticket.id)}/amend`, { method: 'POST', body: JSON.stringify(input) });
    cacheTicket(saved);
    try {
      const state = await apiRequest<{ state: Record<string, unknown> }>('/api/state');
      if (state.state.mahaffeys_cash_drawer) sharedStorage.applyServerValue('mahaffeys_cash_drawer', state.state.mahaffeys_cash_drawer);
      if (state.state.mahaffeys_pull_yard_vehicles) sharedStorage.applyServerValue('mahaffeys_pull_yard_vehicles', state.state.mahaffeys_pull_yard_vehicles);
    } catch (error) {
      console.warn('Ticket edit was saved; related yard records will refresh on the next sync', error);
    }
    return saved;
  },
  history: (ticketId: string) => apiRequest<{ ticketId: string; adminEdited: boolean; history: TicketAdminEdit[]; payoutSettlement: TicketPayoutSettlement | null }>(`/api/tickets/${encodeURIComponent(ticketId)}/amendments`),
};
