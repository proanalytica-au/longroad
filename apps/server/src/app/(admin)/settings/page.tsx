import { ActionForm, ConfirmButton } from '@/components/forms';
import { all } from '@/lib/db';
import { requireAdmin } from '@/lib/session';
import { createToken, createUser, deleteUser, revokeToken } from '../actions';

export default async function Settings() {
  const me = await requireAdmin();
  const users = all('SELECT id, email, role FROM users ORDER BY email');
  const tokens = all('SELECT id, name, role, last_used_at FROM api_tokens ORDER BY id');
  const role = (
    <select name="role" aria-label="Role">
      <option value="admin">Admin</option>
      <option value="viewer">Read only</option>
    </select>
  );
  return (
    <>
      <header className="page"><h1>Settings</h1></header>
      <h2>Users</h2>
      <table>
        <tbody>
          {users.map((u) => (
            <tr key={u.id}>
              <td>{u.email}</td>
              <td>{u.role}</td>
              <td>{u.id !== me.id && <ConfirmButton action={deleteUser.bind(null, u.id)} message={`Remove ${u.email}?`}>Remove</ConfirmButton>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="card">
        <ActionForm action={createUser} submit="Add user">
          <p className="row">
            <input type="email" name="email" placeholder="Email" required />
            <input type="password" name="password" placeholder="Password (10+ characters)" autoComplete="new-password" required />
            {role}
          </p>
        </ActionForm>
      </div>
      <h2>API tokens</h2>
      <p className="muted">For the REST API (<code>/api/v1</code>) and the MCP endpoint (<code>/api/mcp</code>).</p>
      <table>
        <tbody>
          {tokens.map((t) => (
            <tr key={t.id}>
              <td>{t.name}</td>
              <td>{t.role}</td>
              <td>{t.last_used_at ? `Last used ${t.last_used_at.slice(0, 10)}` : 'Never used'}</td>
              <td><ConfirmButton action={revokeToken.bind(null, t.id)} message={`Revoke ${t.name}?`}>Revoke</ConfirmButton></td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="card">
        <ActionForm action={createToken} submit="Create token">
          <p className="row"><input name="name" placeholder="Token name" required />{role}</p>
        </ActionForm>
      </div>
    </>
  );
}
