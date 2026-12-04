import { api, money } from '../api.js';
import { confirmModal, escapeHtml, kpi, pageHead, statusBadge, toast } from '../ui.js';

async function loadBundle() {
  const [overview, recon, audit, users] = await Promise.all([
    api.adminOverview(),
    api.reconciliation(),
    api.audit(),
    api.users(),
  ]);
  return { overview, recon, audit, users };
}

function navQuick() {
  return `
    <div class="card">
      <h3>Quick actions</h3>
      <div class="quick-actions" style="margin-top:.75rem">
        <a class="btn secondary" href="#/parent/approvals">Review approvals</a>
        <a class="btn secondary" href="#/parent/chores">Create chore</a>
        <a class="btn secondary" href="#/parent/earnings">Award bonus</a>
        <a class="btn secondary" href="#/parent/interest">Manage interest</a>
        <a class="btn secondary" href="#/parent/goals">Savings goals</a>
        <a class="btn secondary" href="#/parent/accounts">Account history</a>
        <a class="btn secondary" href="#/parent/reconciliation">Cash reconciliation</a>
      </div>
    </div>`;
}

async function act(label, fn) {
  try {
    await fn();
    toast(label, 'success');
    location.reload();
  } catch (err) {
    toast(err.message, 'error');
  }
}

export async function renderParent(root, section = 'overview') {
  const { overview, recon, audit, users } = await loadBundle();
  const childOptions = overview.children
    .map((c) => `<option value="${c.id}">${escapeHtml(c.display_name)}</option>`)
    .join('');

  if (section === 'overview') {
    root.innerHTML = `
      ${pageHead({ eyebrow: 'Parent', title: 'Family overview' })}
      <div class="grid">
        ${kpi('Total balances', money(overview.cash.virtual_balances_cents))}
        ${kpi('Cash held by parent', money(overview.cash.cash_held_by_parent_cents))}
        ${kpi('Pending approvals', String(
          overview.pending.deposits.length +
          overview.pending.withdrawals.length +
          overview.pending.choreClaims.length
        ))}
        ${kpi('Banked', money(overview.cash.bank_deposited_cents))}
      </div>
      <div class="layout-2" style="margin-top:1rem">
        <div class="card">
          <h3>Children</h3>
          <div class="grid" style="margin-top:.75rem">
            ${overview.children.map((c) => `
              <div class="card">
                <p class="label">${escapeHtml(c.display_name)}</p>
                <p class="value">${money(c.accounts.reduce((s, a) => s + a.balance_cents, 0))}</p>
                <p class="muted">${escapeHtml(c.email)}</p>
                <button class="btn secondary" type="button" data-preview-child="${escapeHtml(c.id)}" style="margin-top:.75rem">Preview as child</button>
              </div>`).join('') || '<p class="muted">No children yet.</p>'}
          </div>
        </div>
        ${navQuick()}
      </div>
    `;
    root.querySelectorAll('[data-preview-child]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await api.startPreview(btn.getAttribute('data-preview-child'));
          location.hash = '#/';
          location.reload();
        } catch (err) {
          toast(err.message || 'Could not start preview', 'error');
        }
      });
    });
    return;
  }

  if (section === 'approvals') {
    const rows = [
      ...overview.pending.deposits.map((d) => ({
        kind: 'Deposit',
        id: d.id,
        who: d.child_name,
        detail: d.account_name,
        amount: d.amount_cents,
        approve: 'dep-approve',
        reject: 'dep-reject',
        confirm: `Approve ${money(d.amount_cents)} cash deposit? This makes the amount available after you confirm physical cash was received.`,
      })),
      ...overview.pending.withdrawals.map((w) => ({
        kind: 'Withdrawal',
        id: w.id,
        who: w.child_name,
        detail: w.account_name,
        amount: w.amount_cents,
        approve: 'wd-approve',
        reject: 'wd-reject',
        confirm: `Approve ${money(w.amount_cents)} withdrawal? This debits the account. Confirm you will pay cash.`,
      })),
      ...overview.pending.choreClaims.map((c) => ({
        kind: 'Chore',
        id: c.id,
        who: c.child_name,
        detail: c.title,
        submittedAt: c.submitted_at,
        amount: c.amount_cents,
        approve: 'ch-approve',
        reject: 'ch-reject',
        confirm: `Approve chore payout of ${money(c.amount_cents)} for “${c.title}”?`,
      })),
    ];

    root.innerHTML = `
      ${pageHead({ eyebrow: 'Approvals', title: 'Approval centre' })}
      <div class="grid">
        ${kpi('Pending deposits', String(overview.pending.deposits.length))}
        ${kpi('Pending withdrawals', String(overview.pending.withdrawals.length))}
        ${kpi('Chore submissions', String(overview.pending.choreClaims.length))}
      </div>
      <div class="stack" style="margin-top:1rem" id="approval-list">
        ${rows.map((r) => `
          <div class="card">
            <div class="page-head" style="margin:0">
              <div>
                <p class="eyebrow">${escapeHtml(r.kind)}</p>
                <h3>${escapeHtml(r.who)} · ${money(r.amount)}</h3>
                <p class="muted">${escapeHtml(r.detail)}</p>
                ${r.submittedAt
                  ? `<p class="muted">Submitted ${escapeHtml(new Date(r.submittedAt).toLocaleString())}</p>`
                  : ''}
              </div>
              ${statusBadge('pending')}
            </div>
            <div class="actions" style="margin-top:.85rem">
              <button class="btn ok" data-act="${r.approve}" data-id="${r.id}" data-confirm="${escapeHtml(r.confirm)}">Approve</button>
              <button class="btn danger" data-act="${r.reject}" data-id="${r.id}">Reject</button>
            </div>
          </div>`).join('') || '<div class="state-banner success">Nothing pending.</div>'}
      </div>
    `;

    root.addEventListener('click', async (e) => {
      const btn = e.target.closest('button[data-act]');
      if (!btn) return;
      const actName = btn.getAttribute('data-act');
      const id = btn.getAttribute('data-id');
      if (actName.endsWith('approve')) {
        const ok = await confirmModal({
          title: 'Confirm approval',
          body: btn.getAttribute('data-confirm'),
          confirmLabel: 'Approve',
        });
        if (!ok) return;
      } else {
        const ok = await confirmModal({
          title: 'Reject request?',
          body: 'This will not create ledger entries.',
          confirmLabel: 'Reject',
          danger: true,
        });
        if (!ok) return;
      }
      btn.disabled = true;
      if (actName === 'dep-approve') await act('Deposit approved', () => api.approveDeposit(id));
      if (actName === 'dep-reject') await act('Deposit rejected', () => api.rejectDeposit(id));
      if (actName === 'wd-approve') await act('Withdrawal approved', () => api.approveWithdrawal(id));
      if (actName === 'wd-reject') await act('Withdrawal rejected', () => api.rejectWithdrawal(id));
      if (actName === 'ch-approve') await act('Chore approved', () => api.approveChore(id));
      if (actName === 'ch-reject') await act('Chore rejected', () => api.rejectChore(id));
    });
    return;
  }

  if (section === 'deposits') {
    const deposits = await api.deposits();
    root.innerHTML = `
      ${pageHead({ eyebrow: 'Deposits', title: 'Deposit management' })}
      <div class="grid">
        ${kpi('Cash received', money(overview.cash.cash_received_cents))}
        ${kpi('Banked', money(overview.cash.bank_deposited_cents))}
        ${kpi('Held by parent', money(overview.cash.cash_held_by_parent_cents))}
      </div>
      <div class="card" style="margin-top:1rem">
        <table>
          <thead><tr><th>Child</th><th>Amount</th><th>Status</th><th>Cash / Bank</th><th></th></tr></thead>
          <tbody>
            ${deposits.map((d) => `<tr>
              <td>${escapeHtml(d.child_name || d.child_user_id)}</td>
              <td>${money(d.amount_cents)}</td>
              <td>${statusBadge(d.status)}</td>
              <td>${d.cash_received_at ? 'Received' : '—'} / ${d.bank_deposited_at ? 'Banked' : 'Not banked'}</td>
              <td class="actions">
                ${d.status === 'approved' && !d.bank_deposited_at
                  ? `<button class="btn secondary" data-bank="${d.id}">Mark banked</button>`
                  : ''}
              </td>
            </tr>`).join('') || '<tr><td colspan="5">No deposits</td></tr>'}
          </tbody>
        </table>
      </div>
    `;
    root.addEventListener('click', async (e) => {
      const id = e.target.getAttribute('data-bank');
      if (!id) return;
      const ok = await confirmModal({
        title: 'Mark bank deposit?',
        body: 'Records that physical cash reached your real bank. Does not change the child virtual balance.',
        confirmLabel: 'Mark banked',
      });
      if (!ok) return;
      await act('Marked banked', () => api.bankDeposit(id));
    });
    return;
  }

  if (section === 'withdrawals') {
    const withdrawals = await api.withdrawals();
    root.innerHTML = `
      ${pageHead({ eyebrow: 'Withdrawals', title: 'Withdrawal management' })}
      <div class="grid">
        ${kpi('Cash paid out', money(overview.cash.cash_paid_cents))}
        ${kpi('Pending', String(overview.pending.withdrawals.length))}
      </div>
      <div class="card" style="margin-top:1rem">
        <table>
          <thead><tr><th>Child</th><th>Amount</th><th>Status</th><th>Paid</th><th></th></tr></thead>
          <tbody>
            ${withdrawals.map((w) => `<tr>
              <td>${escapeHtml(w.child_name || w.child_user_id)}</td>
              <td>${money(w.amount_cents)}</td>
              <td>${statusBadge(w.status)}</td>
              <td>${w.cash_paid_at ? new Date(w.cash_paid_at).toLocaleString() : '—'}</td>
              <td>${w.status === 'approved' && !w.cash_paid_at
                ? `<button class="btn secondary" data-paid="${w.id}">Mark paid</button>`
                : ''}</td>
            </tr>`).join('') || '<tr><td colspan="5">No withdrawals</td></tr>'}
          </tbody>
        </table>
      </div>
    `;
    root.addEventListener('click', async (e) => {
      const id = e.target.getAttribute('data-paid');
      if (!id) return;
      const ok = await confirmModal({
        title: 'Confirm cash paid?',
        body: 'Records that cash was physically paid to the child.',
        confirmLabel: 'Mark paid',
      });
      if (!ok) return;
      await act('Marked paid', () => api.paidWithdrawal(id));
    });
    return;
  }

  if (section === 'chores') {
    root.innerHTML = `
      ${pageHead({ eyebrow: 'Chores', title: 'Chore management' })}
      <div class="card">
        <h3>Create chore</h3>
        <form class="inline" id="chore-form" style="margin-top:.75rem">
          <label>Title<input name="title" required /></label>
          <label>Amount<input name="amount" type="number" min="0.01" step="0.01" required /></label>
          <label>Pays to<select name="destinationAccountType">
            <option value="chequing">Chequing</option>
            <option value="savings">Savings</option>
            <option value="investment_cash">Investment Cash</option>
          </select></label>
          <label>Description<input name="description" /></label>
          <button class="btn primary" type="submit">Add chore</button>
        </form>
      </div>
      <div class="card" style="margin-top:1rem">
        <h3>Pending chore claims</h3>
        <table style="margin-top:.75rem">
          <thead>
            <tr><th>Submitted</th><th>Child</th><th>Chore</th><th>Amount</th><th></th></tr>
          </thead>
          <tbody>
            ${overview.pending.choreClaims.map((c) => `<tr>
              <td>${new Date(c.submitted_at).toLocaleString()}</td>
              <td>${escapeHtml(c.child_name)}</td>
              <td>${escapeHtml(c.title)}</td>
              <td>${money(c.amount_cents)}</td>
              <td><a class="btn secondary" href="#/parent/approvals">Review</a></td>
            </tr>`).join('') || '<tr><td colspan="5">No pending chore submissions.</td></tr>'}
          </tbody>
        </table>
      </div>
    `;
    root.querySelector('#chore-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      await act('Chore created', () => api.createChore(Object.fromEntries(fd.entries())));
    });
    return;
  }

  if (section === 'earnings') {
    root.innerHTML = `
      ${pageHead({ eyebrow: 'Earnings', title: 'Bonuses & earnings' })}
      <div class="card">
        <h3>Award bonus</h3>
        <form class="inline" id="bonus-form" style="margin-top:.75rem">
          <label>Child<select name="childUserId">${childOptions}</select></label>
          <label>Amount<input name="amount" type="number" min="0.01" step="0.01" required /></label>
          <label>Account<select name="accountType">
            <option value="chequing">Chequing</option>
            <option value="savings">Savings</option>
            <option value="investment_cash">Investment Cash</option>
          </select></label>
          <label>Note<input name="description" value="Bonus" /></label>
          <button class="btn ok" type="submit">Award</button>
        </form>
      </div>
    `;
    root.querySelector('#bonus-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const ok = await confirmModal({
        title: 'Award bonus?',
        body: `Post ${fd.get('amount')} CAD bonus to the selected account.`,
        confirmLabel: 'Award bonus',
      });
      if (!ok) return;
      await act('Bonus posted', () => api.bonus(Object.fromEntries(fd.entries())));
    });
    return;
  }

  if (section === 'interest') {
    root.innerHTML = `
      ${pageHead({ eyebrow: 'Interest', title: 'Savings interest' })}
      <div class="banner info">
        <strong>Two-step interest.</strong>
        <strong>Accrue today</strong> records each active savings account’s daily interest (ACT/365 on today’s balance) in the accrual ledger — balances do not change yet.
        <strong>Credit month</strong> pays out all uncredited accruals for the <em>current calendar month</em> into each savings account as a posted transaction.
        A scheduled job accrues nightly and credits the prior month on the 1st.
      </div>
      <div class="grid">
        ${overview.interestRules.slice(0, 1).map((r) => kpi('Current rate', `${(r.annual_rate_bps / 100).toFixed(2)}%`)).join('') || kpi('Current rate', '—')}
      </div>
      <div class="card" style="margin-top:1rem">
        <form class="inline" id="rate-form">
          <label>Rate (bps)<input name="annualRateBps" type="number" min="0" value="300" required /></label>
          <button class="btn primary" type="submit">Set rate</button>
        </form>
        <div class="row" style="margin-top:.75rem">
          <button class="btn secondary" id="accrue">Accrue today</button>
          <button class="btn secondary" id="credit">Credit month</button>
        </div>
        <p class="muted" id="interest-action-result" style="margin-top:.75rem"></p>
      </div>
    `;
    root.querySelector('#rate-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      await act('Interest rate updated', () => api.setInterest({ annualRateBps: Number(fd.get('annualRateBps')) }));
    });
    const resultEl = root.querySelector('#interest-action-result');
    root.querySelector('#accrue').onclick = async () => {
      try {
        const r = await api.accrueInterest();
        let msg;
        if (r.skipped === 'no_rule') msg = 'No interest rate rule applies for today.';
        else if (!r.accruedAccounts) {
          msg = `No new accrual rows for ${r.businessDate} (already run today and/or $0 savings balances).`;
        } else {
          msg = `Recorded daily accrual for ${r.accruedAccounts} savings account(s) on ${r.businessDate} at ${(r.rateBps / 100).toFixed(2)}% APR. Balances unchanged until you credit the month.`;
        }
        if (resultEl) resultEl.textContent = msg;
        toast('Accrual run complete', 'success');
      } catch (err) {
        toast(err.message, 'error');
      }
    };
    root.querySelector('#credit').onclick = async () => {
      try {
        const r = await api.creditInterest();
        let msg;
        if (!r.credits?.length) {
          msg = `Nothing to pay for ${r.period}: no uncredited accruals (run Accrue today first, or already credited).`;
        } else {
          const total = r.credits.reduce((s, c) => s + c.amountCents, 0);
          msg = `Paid ${money(total)} to ${r.credits.length} account(s) for ${r.period}. Check child savings balances and account history.`;
        }
        if (resultEl) resultEl.textContent = msg;
        toast('Monthly credit complete', 'success');
      } catch (err) {
        toast(err.message, 'error');
      }
    };
    return;
  }

  if (section === 'goals') {
    const children = await api.adminGoals();
    root.innerHTML = `
      ${pageHead({ eyebrow: 'Goals', title: 'Children’s savings goals' })}
      <div class="banner info">Removing a goal releases earmarked money back to available balance. Children can also remove goals from their Goals page.</div>
      <div class="stack" style="margin-top:1rem">
        ${children.map((c) => `
          <div class="card">
            <h3>${escapeHtml(c.display_name)}</h3>
            ${(c.goals || []).map((g) => `
              <div class="card accent-savings" style="margin-top:.75rem">
                <div class="row" style="justify-content:space-between;align-items:center">
                  <h4 style="margin:0">${escapeHtml(g.name)}</h4>
                  <button class="btn secondary admin-cancel-goal" type="button" data-goal="${escapeHtml(g.id)}">Remove</button>
                </div>
                <p class="muted">${money(g.allocated_cents)} of ${money(g.target_cents)} · ${g.progress_pct}%</p>
              </div>`).join('') || '<p class="muted">No active goals.</p>'}
          </div>`).join('') || '<p class="muted">No children.</p>'}
      </div>
    `;
    root.querySelectorAll('.admin-cancel-goal').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const ok = await confirmModal({
          title: 'Remove this goal?',
          body: 'Earmarked money is released. The child will no longer see this goal.',
          confirmLabel: 'Remove goal',
        });
        if (!ok) return;
        await act('Goal removed', () => api.adminCancelGoal(btn.getAttribute('data-goal')));
      });
    });
    return;
  }

  if (section === 'accounts') {
    const flatAccounts = overview.children.flatMap((c) =>
      c.accounts.map((a) => ({ ...a, childName: c.display_name }))
    );
    root.innerHTML = `
      ${pageHead({ eyebrow: 'Accounts', title: 'Per-account history' })}
      <div class="banner info">Children see the same history under Accounts → Recent activity. Pick an account below.</div>
      <div class="card">
        <label class="label">Account
          <select id="parent-hist-account" style="width:100%;margin-top:.35rem">
            ${flatAccounts.map((a) => `<option value="${a.id}">${escapeHtml(a.childName)} — ${escapeHtml(a.name)} (${money(a.balance_cents)})</option>`).join('')}
          </select>
        </label>
        <div id="parent-txns" style="margin-top:1rem"></div>
      </div>
    `;
    const sel = root.querySelector('#parent-hist-account');
    const txEl = root.querySelector('#parent-txns');
    async function loadParentTx(accountId) {
      txEl.innerHTML = '<p class="muted">Loading…</p>';
      const rows = await api.transactions(accountId);
      txEl.innerHTML = `
        <table>
          <thead><tr><th>When</th><th>Type</th><th>Description</th><th>Amount</th><th>Status</th></tr></thead>
          <tbody>
            ${rows.map((r) => `<tr>
              <td>${new Date(r.created_at).toLocaleString()}</td>
              <td>${escapeHtml(r.type)}</td>
              <td>${escapeHtml(r.description)}</td>
              <td>${r.direction === 'debit' ? '+' : '−'}${money(r.amount_cents)}</td>
              <td>${statusBadge(r.status)}</td>
            </tr>`).join('') || '<tr><td colspan="5">No transactions yet</td></tr>'}
          </tbody>
        </table>`;
    }
    if (sel?.value) await loadParentTx(sel.value);
    sel?.addEventListener('change', () => loadParentTx(sel.value));
    return;
  }

  if (section === 'investments') {
    root.innerHTML = `
      ${pageHead({ eyebrow: 'Investments', title: 'Simulated market admin' })}
      <div class="banner sim">Educational market only — no real securities.</div>
      <div class="card">
        <button class="btn primary" id="tick">Tick simulated market</button>
      </div>
    `;
    root.querySelector('#tick').onclick = () => act('Market ticked', () => api.tickMarket());
    return;
  }

  if (section === 'reconciliation') {
    root.innerHTML = `
      ${pageHead({ eyebrow: 'Cash', title: 'Reconciliation' })}
      <div class="grid">
        ${kpi('Virtual balances', money(recon.summary.virtual_balances_cents))}
        ${kpi('Cash received', money(recon.summary.cash_received_cents))}
        ${kpi('Bank deposited', money(recon.summary.bank_deposited_cents))}
        ${kpi('Held by parent', money(recon.summary.cash_held_by_parent_cents))}
      </div>
      <div class="card" style="margin-top:1rem">
        <table>
          <thead><tr><th>When</th><th>Type</th><th>Amount</th><th>By</th><th>Note</th></tr></thead>
          <tbody>
            ${recon.events.map((e) => `<tr>
              <td>${new Date(e.created_at).toLocaleString()}</td>
              <td>${escapeHtml(e.event_type)}</td>
              <td>${money(e.amount_cents)}</td>
              <td>${escapeHtml(e.recorded_by_name)}</td>
              <td>${escapeHtml(e.note || '')}</td>
            </tr>`).join('') || '<tr><td colspan="5">No events</td></tr>'}
          </tbody>
        </table>
      </div>
    `;
    return;
  }

  // settings
  let updateInfo = { currentVersion: '—', lastCheckUtc: null, releaseUrl: '#', repo: '' };
  try {
    updateInfo = await api.updateStatus();
  } catch {
    /* non-fatal */
  }

  root.innerHTML = `
    ${pageHead({ eyebrow: 'System', title: 'Audit & settings' })}
    <div class="grid">
      ${kpi('Users', String(users.length))}
      ${kpi('Audit events', String(audit.length))}
      ${kpi('Version', escapeHtml(updateInfo.currentVersion || '—'))}
    </div>
    <div class="card" style="margin-top:1rem" id="update-card">
      <h3>Updates</h3>
      <p class="muted" style="margin-top:.5rem">
        Checks the public GitHub Releases feed (same pattern as Unison). Applying an update uses
        <code>deploy/update-from-github.sh</code> on the host.
      </p>
      <p class="muted" id="update-status" style="margin-top:.75rem">
        ${updateInfo.lastCheckUtc
          ? `Last checked ${escapeHtml(new Date(updateInfo.lastCheckUtc).toLocaleString())}.`
          : 'Not checked yet.'}
      </p>
      <div class="row" style="margin-top:.75rem">
        <button class="btn primary" type="button" id="check-updates">Check for updates</button>
        <a class="btn secondary" href="${escapeHtml(updateInfo.releaseUrl || '#')}" target="_blank" rel="noopener">Releases</a>
      </div>
    </div>
    <div class="card" style="margin-top:1rem">
      <h3>Family display names</h3>
      <p class="muted" style="margin-top:.35rem">How each person appears in the app (e.g. Dad, Mom, Josiah). Email sign-in is unchanged.</p>
      <table style="margin-top:.75rem">
        <thead><tr><th>Name</th><th>Email</th><th>Role</th><th></th></tr></thead>
        <tbody>
          ${users.map((u) => `
            <tr>
              <td>
                <form class="inline rename-user-form" data-user="${escapeHtml(u.id)}" style="gap:.35rem">
                  <input name="displayName" value="${escapeHtml(u.display_name)}" required maxlength="80" />
                </form>
              </td>
              <td>${escapeHtml(u.email)}</td>
              <td>${escapeHtml(u.role)}</td>
              <td>
                <button class="btn secondary save-user-name" type="button" data-user="${escapeHtml(u.id)}">Save</button>
              </td>
            </tr>`).join('')}
        </tbody>
      </table>
    </div>
    <div class="card" style="margin-top:1rem">
      <h3>Add family user</h3>
      <form class="inline" id="user-form" style="margin-top:.75rem">
        <label>Email<input name="email" type="email" required /></label>
        <label>Name<input name="displayName" required /></label>
        <label>Role<select name="role"><option value="child">child</option><option value="parent">parent</option></select></label>
        <button class="btn primary" type="submit">Create</button>
      </form>
    </div>
    <div class="card" style="margin-top:1rem">
      <h3>Add savings account</h3>
      <p class="muted" style="margin-top:.35rem">Extra savings buckets (e.g. Church) earn interest like the main Savings account.</p>
      <form class="inline" id="savings-form" style="margin-top:.75rem">
        <label>Child
          <select name="childUserId" required>
            <option value="">—</option>
            ${users.filter((u) => u.role === 'child').map((u) => `<option value="${escapeHtml(u.id)}">${escapeHtml(u.display_name)}</option>`).join('')}
          </select>
        </label>
        <label>Nickname<input name="name" placeholder="Church" required /></label>
        <button class="btn primary" type="submit">Create</button>
      </form>
    </div>
    <div class="card" style="margin-top:1rem">
      <h3>Opening balance</h3>
      <form class="inline" id="open-form" style="margin-top:.75rem">
        <label>Account ID<input name="accountId" required /></label>
        <label>Amount<input name="amount" type="number" min="0.01" step="0.01" required /></label>
        <button class="btn secondary" type="submit">Post opening</button>
      </form>
    </div>
    <div class="card" style="margin-top:1rem">
      <h3>Audit log</h3>
      <table>
        <thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Entity</th></tr></thead>
        <tbody>
          ${audit.slice(0, 40).map((a) => `<tr>
            <td>${new Date(a.created_at).toLocaleString()}</td>
            <td>${escapeHtml(a.actor_name || a.actor_email || '—')}</td>
            <td>${escapeHtml(a.action)}</td>
            <td>${escapeHtml(a.entity_type)} ${escapeHtml(a.entity_id || '')}</td>
          </tr>`).join('')}
        </tbody>
      </table>
    </div>
  `;
  root.querySelector('#check-updates')?.addEventListener('click', async () => {
    const statusEl = root.querySelector('#update-status');
    const btn = root.querySelector('#check-updates');
    if (btn) btn.disabled = true;
    try {
      const result = await api.checkUpdates();
      if (result.errorMessage) {
        if (statusEl) statusEl.textContent = result.errorMessage;
        toast(result.errorMessage, 'error');
        return;
      }
      if (result.updateAvailable) {
        const msg = `Update available: ${result.currentVersion} → ${result.latestVersion}`;
        if (statusEl) {
          statusEl.innerHTML = `${escapeHtml(msg)}. <a href="${escapeHtml(result.releaseUrl)}" target="_blank" rel="noopener">View release</a>`;
        }
        toast(msg, 'success');
      } else {
        const msg = `Up to date (v${result.latestVersion || result.currentVersion}).`;
        if (statusEl) statusEl.textContent = msg;
        toast(msg, 'success');
      }
    } catch (err) {
      if (statusEl) statusEl.textContent = err.message;
      toast(err.message, 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  });
  root.querySelectorAll('.save-user-name').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const userId = btn.getAttribute('data-user');
      const form = root.querySelector(`.rename-user-form[data-user="${CSS.escape(userId)}"]`);
      if (!form) return;
      const name = new FormData(form).get('displayName');
      btn.disabled = true;
      try {
        await api.updateUserName(userId, name);
        toast('Name updated', 'success');
        location.reload();
      } catch (err) {
        toast(err.message, 'error');
        btn.disabled = false;
      }
    });
  });
  root.querySelector('#user-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await act('User created', () => api.createUser(Object.fromEntries(fd.entries())));
  });
  root.querySelector('#savings-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await act('Savings account created', () =>
      api.createSavingsAccount({
        childUserId: fd.get('childUserId'),
        name: fd.get('name'),
      })
    );
    e.target.reset();
  });
  root.querySelector('#open-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const ok = await confirmModal({
      title: 'Post opening balance?',
      body: 'Only allowed on zero-balance accounts.',
      confirmLabel: 'Post opening',
    });
    if (!ok) return;
    await act('Opening balance posted', () => api.openingBalance(Object.fromEntries(fd.entries())));
  });
}
