/** The page in site/index.html, which opens divitap://join/<code>. Chat apps only make web addresses clickable. */
const INVITE_PAGE = 'https://darknp611-ctrl.github.io/divitap/';

/** The code sits after #, a part browsers never send to the web server. */
export function inviteLink(code: string): string {
  return `${INVITE_PAGE}#${code}`;
}
