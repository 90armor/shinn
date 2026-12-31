/** Chat apps that name themselves in their own browser's user agent. */
const APPS = /FBAN|FBAV|FB_IAB|Messenger|Instagram|Viber|Line\//i;

/**
 * Whether this is an app's own browser (a link opened inside Messenger or
 * Viber), where Google refuses to sign people in. By the user agent: a known
 * app's name, Android's mark for an app's web view, or an iPhone browser that
 * does not say Safari, which only web views leave out. A page on the home
 * screen (`standalone`) leaves it out too, but is no app's browser. A guess,
 * so it only adds a hint and never hides the button.
 */
export function isInAppBrowser(
  userAgent: string,
  standalone: boolean,
): boolean {
  if (standalone) return false;
  return (
    APPS.test(userAgent) ||
    /; wv\)/.test(userAgent) ||
    (/iPhone|iPad|iPod/.test(userAgent) && !/Safari\//.test(userAgent))
  );
}
