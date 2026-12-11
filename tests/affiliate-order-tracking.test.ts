import assert from 'node:assert/strict';
import test from 'node:test';
import { affiliateCommissionServices, isAffiliateCommissionServicePath } from '../affiliateLandingPages';
import {
  affiliateOrderServicePathFor,
  resolveVerifiedAffiliateOrder,
  stripClientAffiliateFields,
  verifiedAffiliateOrderFields,
} from '../server/affiliateOrderTracking';
import { orderEmailCatalog } from '../orderEmailCatalog';

test('every order form maps to a supported affiliate commission service', () => {
  for (const form of orderEmailCatalog) {
    const servicePath = affiliateOrderServicePathFor(form.key);
    assert.ok(isAffiliateCommissionServicePath(servicePath), `${form.key} should use a supported service path`);
    assert.ok(affiliateCommissionServices.some((service) => service.path === servicePath), `${form.key} should have a service label`);
  }
});

test('affiliate order attribution uses the active profile record rather than client-supplied identity', async () => {
  let queryText = '';
  let queryValues: unknown[] = [];
  const pool = {
    query: async (sql: string, values: unknown[] = []) => {
      queryText = sql;
      queryValues = values;
      return {
        rows: [{
          id: 14,
          referral_code: 'IPT-REAL-14',
          display_name: 'Verified Affiliate',
          email: 'verified@example.test',
          company_name: 'Verified Company',
          phone: '0836000152',
        }],
        rowCount: 1,
      };
    },
  };

  const affiliate = await resolveVerifiedAffiliateOrder(pool as never, 'landline-numbers', {
    affiliate_ref: 'ipt-real-14',
    affiliate_name: 'Forged Name',
    affiliate_email: 'forged@example.test',
    affiliate_company: 'Forged Company',
    affiliate_phone: '0111111111',
    affiliate_campaign: 'summer',
    affiliate_landing_path: '/services/landline-numbers',
  });

  assert.ok(queryText.includes('FROM referral_profiles'));
  assert.ok(queryText.includes('is_active = TRUE'));
  assert.deepEqual(queryValues, ['IPT-REAL-14']);
  assert.deepEqual(affiliate, {
    profileId: 14,
    referralCode: 'IPT-REAL-14',
    name: 'Verified Affiliate',
    email: 'verified@example.test',
    company: 'Verified Company',
    phone: '0836000152',
    servicePath: '/services/landline-numbers',
    campaign: 'summer',
    landingPath: '/services/landline-numbers',
  });
  assert.deepEqual(verifiedAffiliateOrderFields(affiliate!), {
    affiliate_status: 'Verified affiliate referral',
    affiliate_ref: 'IPT-REAL-14',
    affiliate_name: 'Verified Affiliate',
    affiliate_email: 'verified@example.test',
    affiliate_company: 'Verified Company',
    affiliate_phone: '0836000152',
    affiliate_campaign: 'summer',
    affiliate_landing_path: '/services/landline-numbers',
  });
});

test('inactive, missing and malformed referral codes do not create order attribution', async () => {
  let queried = false;
  const pool = {
    query: async () => {
      queried = true;
      return { rows: [], rowCount: 0 };
    },
  };

  assert.equal(await resolveVerifiedAffiliateOrder(pool as never, 'landline-numbers', { affiliate_ref: '<script>' }), null);
  assert.equal(queried, false);
  assert.equal(await resolveVerifiedAffiliateOrder(pool as never, 'landline-numbers', { affiliate_ref: 'IPT-INACTIVE' }), null);
  assert.equal(queried, true);
});

test('client-provided affiliate identities are stripped before customer order details are rendered', () => {
  assert.deepEqual(stripClientAffiliateFields({
    name: 'Customer Example',
    email: 'customer@example.test',
    affiliate_ref: 'IPT-FAKE',
    affiliate_name: 'Fake Name',
    affiliate_email: 'fake@example.test',
    agent_phone: '0111111111',
    partner_id: 'FAKE-PARTNER',
    ref: 'UNVERIFIED',
    plan_selection: 'Business plan',
  }), {
    name: 'Customer Example',
    email: 'customer@example.test',
    plan_selection: 'Business plan',
  });
});
