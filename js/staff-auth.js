// Staff login with the PIN (used by admin.html and the store's admin bar)
async function post(action, body) {
  const res = await fetch('api/auth.php?action=' + action, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  });
  const data = await res.json().catch(() => ({ error: 'Server error' }));
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

export const pinLogin = pin => post('pin_login', { pin });
export const logout   = () => post('logout', {});
export async function authStatus() {
  const res = await fetch('api/auth.php?action=status');
  const data = await res.json().catch(() => ({ error: 'Server error' }));
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}
