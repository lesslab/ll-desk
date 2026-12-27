import { tr } from '../lib/uilang';
/**
 * [INPUT]: Layout, Csrf and Flash from ./layout; AuthInfo from ../lib/context
 * [OUTPUT]: NewProductPage
 * [POS]: agent page behind "New product" in the sidebar's product menu; it only renders the form that posts to /products
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { AuthInfo } from '../lib/context';
import { Csrf, Flash, Layout } from './layout';

export function NewProductPage({ auth, csrf, error, values }: { auth: AuthInfo; csrf: string; error?: string | undefined; values?: { name: string; slug: string } | undefined }) {
  return (
    <Layout title={tr("New product")} csrf={csrf} auth={auth}>
      <div class="narrow">
        <div class="page-head">
          <h1>{tr("New product")}</h1>
        </div>
        <p class="page-sub">{tr("Each product gets its own contact form, branding, inbox and API keys.")}</p>
        <Flash error={error} />
        <section class="card">
          <form method="post" action="/products" class="stack">
            <Csrf token={csrf} />
            <label>{tr("Name ")}<input name="name" required maxlength={100} value={values?.name ?? ''} autocomplete="off" autofocus />
              <span class="muted small">{tr("Agents see it in the product menu.")}</span>
            </label>
            <label>
              {/* The hyphen is escaped: browsers compile `pattern` with the v flag, which rejects a bare one. */}{tr("Slug ")}<input name="slug" required pattern="[a-z0-9\-]+" maxlength={40} value={values?.slug ?? ''} autocomplete="off" autocapitalize="none" spellcheck={false} />
              <span class="muted small">{tr("Lowercase letters, numbers and hyphens. The contact form will be at ")}<code>{tr("/w/<slug>/new")}</code>.
              </span>
            </label>
            <div class="row-tight">
              <button type="submit">{tr("Create product")}</button>
              <a class="button ghost" href="/tickets">{tr("Cancel")}</a>
            </div>
          </form>
        </section>
      </div>
    </Layout>
  );
}
