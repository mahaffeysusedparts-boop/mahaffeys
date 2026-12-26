import { describe, expect, it } from 'vitest';
import { formatLeadForwardText, isAppleMobile, isForwardPhone, smsHref, smsRecipient } from './leadForwardText';

describe('lead forward text', () => {
  it('builds a clean summary of the seven website fields', () => {
    expect(formatLeadForwardText({
      sellerName: 'Jane Doe',
      phone: '(864) 555-0199',
      location: 'Lancaster, SC',
      yearMakeModel: '2004 Honda Civic',
      runs: 'Yes',
      hasTitle: 'No',
      otherInfo: 'Needs a tow',
    })).toBe([
      "Mahaffey's junk car lead",
      'Name: Jane Doe',
      'Phone: (864) 555-0199',
      'Location: Lancaster, SC',
      'Vehicle: 2004 Honda Civic',
      'Runs: Yes',
      'Title: No',
      'Other Info: Needs a tow',
    ].join('\n'));
  });

  it('builds iPad and desktop Messages links', () => {
    expect(smsRecipient('(864) 555-0199')).toBe('+18645550199');
    expect(isForwardPhone('864-555-0199')).toBe(true);
    expect(isForwardPhone('555')).toBe(false);
    expect(smsHref('8645550199', 'Vehicle: Civic', true)).toBe('sms:+18645550199&body=Vehicle%3A%20Civic');
    expect(smsHref('8645550199', 'Vehicle: Civic', false)).toBe('sms:+18645550199?body=Vehicle%3A%20Civic');
    expect(isAppleMobile('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)')).toBe(true);
    expect(isAppleMobile('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe(false);
  });
});
