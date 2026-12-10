// Sends the sign-in email through Cloudflare Email Service (the `send_email` binding).
import type { SignInMail } from "../app/middleware/dependencies.ts";
import { createTranslator } from "../app/i18n/translator.ts";
import { DEFAULT_LOCALE, directionFor, isLocale } from "../app/i18n/locales.ts";

/** The parts of the binding used here, so tests can pass a fake. */
export interface EmailBinding {
  send(message: {
    from: { name: string; email: string };
    to: string;
    subject: string;
    text: string;
    html: string;
    headers?: Record<string, string>;
  }): Promise<{ messageId: string }>;
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export function createCloudflareSignInMail(binding: EmailBinding, from: string): SignInMail {
  return {
    async send({ to, link, code, locale }) {
      let language = isLocale(locale) ? locale : DEFAULT_LOCALE;
      let { t } = createTranslator(language);
      let text = t("account.mail.body", { code, link });
      // The same words as the text part; the link is the only markup.
      let paragraphs = text
        .split("\n\n")
        .map((part) =>
          part === link || part.endsWith(`\n${link}`)
            ? `<p>${escapeHtml(part.slice(0, -link.length).trim())}<br><a href="${escapeHtml(link)}">${escapeHtml(link)}</a></p>`
            : `<p>${escapeHtml(part)}</p>`,
        )
        .join("");
      await binding.send({
        from: { name: t("app.name"), email: from },
        to,
        subject: t("account.mail.subject", { code }),
        text,
        html: `<!doctype html><html lang="${language}" dir="${directionFor(language)}"><body>${paragraphs}</body></html>`,
        headers: { "Auto-Submitted": "auto-generated" },
      });
    },
  };
}

/** Local development without the binding: the code and link go to the console. */
export const logSignInMail: SignInMail = {
  async send({ to, link, code }) {
    console.log(`[sign-in] code ${code} and link for ${to}: ${link}`);
  },
};
