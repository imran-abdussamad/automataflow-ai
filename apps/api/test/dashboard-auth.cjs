const { test } = require('node:test');
const assert = require('node:assert/strict');

const { DashboardAuthGuard } = require('../dist/phone/dashboard-auth.guard');

function context(token, org='test-org') {
  return {
    switchToHttp: () => ({
      getRequest: () => ({
        method:'GET', query:{organisationId:org},
        headers: token ? { authorization: token } : {},
      }),
    }),
  };
}

test('dashboard API accepts the configured operator bearer token', () => {
  const previous = process.env.DASHBOARD_API_TOKEN;
  process.env.DASHBOARD_API_TOKEN = 'test-dashboard-token-that-is-long-enough-123';
  const oldScope = process.env.DASHBOARD_ORGANISATION_ID;
  process.env.DASHBOARD_ORGANISATION_ID='test-org';
  try {
    const guard = new DashboardAuthGuard();
    assert.throws(()=>guard.canActivate(context('Bearer '+process.env.DASHBOARD_API_TOKEN,'wrong-org')),/Organisation unavailable/);
    assert.equal(guard.canActivate(context('Bearer ' + process.env.DASHBOARD_API_TOKEN)), true);
  } finally {
    if(oldScope===undefined) delete process.env.DASHBOARD_ORGANISATION_ID;
    else process.env.DASHBOARD_ORGANISATION_ID=oldScope;
    if (previous === undefined) delete process.env.DASHBOARD_API_TOKEN;
    else process.env.DASHBOARD_API_TOKEN = previous;
  }
});

test('dashboard API rejects an invalid bearer token', () => {
  const previous = process.env.DASHBOARD_API_TOKEN;
  process.env.DASHBOARD_API_TOKEN = 'test-dashboard-token-that-is-long-enough-123';
  try {
    const guard = new DashboardAuthGuard();
    assert.throws(() => guard.canActivate(context('Bearer wrong-token')), /Invalid dashboard bearer token/);
  } finally {
    if (previous === undefined) delete process.env.DASHBOARD_API_TOKEN;
    else process.env.DASHBOARD_API_TOKEN = previous;
  }
});

test('dashboard API remains disabled when a strong token is not configured', () => {
  const previous = process.env.DASHBOARD_API_TOKEN;
  delete process.env.DASHBOARD_API_TOKEN;
  try {
    const guard = new DashboardAuthGuard();
    assert.throws(() => guard.canActivate(context(undefined)), /DASHBOARD_API_TOKEN is configured/);
  } finally {
    if (previous === undefined) delete process.env.DASHBOARD_API_TOKEN;
    else process.env.DASHBOARD_API_TOKEN = previous;
  }
});
