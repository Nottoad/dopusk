export type IconName =
  | "arrowUpRight"
  | "browser"
  | "checkSquare"
  | "clock"
  | "database"
  | "fileText"
  | "gitCompare"
  | "globe"
  | "grid"
  | "inbox"
  | "key"
  | "logOut"
  | "plug"
  | "server"
  | "settings"
  | "star"
  | "terminal"
  | "users";

const ICON_BODY: Record<IconName, string> = {
  arrowUpRight:
    '<path d="M5 11L11 5M6.5 5H11V9.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="square" stroke-linejoin="miter"/>',
  browser:
    '<rect x="2" y="2.5" width="12" height="11" stroke="currentColor" stroke-width="1.6" stroke-linejoin="miter"/><path d="M2 5.8H14M4.5 4.2H5.2M7 4.2H7.7" stroke="currentColor" stroke-width="1.4" stroke-linecap="square"/>',
  checkSquare:
    '<rect x="2.5" y="2.5" width="11" height="11" stroke="currentColor" stroke-width="1.6"/><path d="M5 8.2L7 10.2L11 5.8" stroke="currentColor" stroke-width="1.6" stroke-linecap="square" stroke-linejoin="miter"/>',
  clock:
    '<circle cx="8" cy="8" r="5.8" stroke="currentColor" stroke-width="1.6"/><path d="M8 4.8V8.2L10.4 9.8" stroke="currentColor" stroke-width="1.6" stroke-linecap="square" stroke-linejoin="miter"/>',
  database:
    '<ellipse cx="8" cy="4.2" rx="5.2" ry="2" stroke="currentColor" stroke-width="1.6"/><path d="M2.8 4.2V11.8C2.8 12.9 5.1 13.8 8 13.8C10.9 13.8 13.2 12.9 13.2 11.8V4.2M2.8 8C2.8 9.1 5.1 10 8 10C10.9 10 13.2 9.1 13.2 8" stroke="currentColor" stroke-width="1.6"/>',
  fileText:
    '<path d="M3.5 2.5H10L12.5 5V13.5H3.5V2.5ZM5.5 7.5H10.5M5.5 10.5H9" stroke="currentColor" stroke-width="1.6" stroke-linecap="square"/>',
  gitCompare:
    '<circle cx="4.5" cy="4" r="1.8" stroke="currentColor" stroke-width="1.6"/><circle cx="11.5" cy="12" r="1.8" stroke="currentColor" stroke-width="1.6"/><path d="M4.5 6V12.5M11.5 10V4H8.5M9.5 2.5L8 4L9.5 5.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="square"/>',
  globe:
    '<circle cx="8" cy="8" r="6" stroke="currentColor" stroke-width="1.6"/><ellipse cx="8" cy="8" rx="2.8" ry="6" stroke="currentColor" stroke-width="1.4"/><path d="M2.2 8H13.8" stroke="currentColor" stroke-width="1.4"/>',
  grid: '<rect x="2.5" y="2.5" width="4.5" height="4.5" stroke="currentColor" stroke-width="1.6"/><rect x="9" y="2.5" width="4.5" height="4.5" stroke="currentColor" stroke-width="1.6"/><rect x="2.5" y="9" width="4.5" height="4.5" stroke="currentColor" stroke-width="1.6"/><rect x="9" y="9" width="4.5" height="4.5" stroke="currentColor" stroke-width="1.6"/>',
  inbox:
    '<path d="M2.5 3H13.5V13H2.5V3ZM2.5 9.5H5.5L6.5 11H9.5L10.5 9.5H13.5" stroke="currentColor" stroke-width="1.6" stroke-linejoin="miter"/>',
  key: '<circle cx="5.5" cy="8" r="3" stroke="currentColor" stroke-width="1.6"/><path d="M8.5 8H14M12 8V10.5M14 8V10" stroke="currentColor" stroke-width="1.6" stroke-linecap="square"/>',
  logOut:
    '<path d="M6.5 2.5H3V13.5H6.5M10 5L13 8L10 11M6 8H12.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="square" stroke-linejoin="miter"/>',
  plug: '<path d="M5.5 2.5V5.5M10.5 2.5V5.5M3.5 5.5H12.5V8.5C12.5 10.4 10.9 11.5 8 11.5C5.1 11.5 3.5 10.4 3.5 8.5V5.5ZM8 11.5V14" stroke="currentColor" stroke-width="1.6" stroke-linecap="square" stroke-linejoin="miter"/>',
  server:
    '<rect x="2.5" y="2.5" width="11" height="4.5" stroke="currentColor" stroke-width="1.6"/><rect x="2.5" y="9" width="11" height="4.5" stroke="currentColor" stroke-width="1.6"/><path d="M4.8 4.8H5.5M4.8 11.3H5.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="square"/>',
  settings:
    '<circle cx="8" cy="8" r="2.4" stroke="currentColor" stroke-width="1.6"/><path d="M8 2V3.6M8 12.4V14M2 8H3.6M12.4 8H14M3.8 3.8L4.9 4.9M11.1 11.1L12.2 12.2M12.2 3.8L11.1 4.9M4.9 11.1L3.8 12.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="square"/>',
  star: '<path d="M8 2.4L9.5 6.3L13.7 6.5L10.5 9.2L11.5 13.3L8 11L4.5 13.3L5.5 9.2L2.3 6.5L6.5 6.3L8 2.4Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="miter"/>',
  terminal:
    '<rect x="2" y="2.5" width="12" height="11" stroke="currentColor" stroke-width="1.6"/><path d="M4.8 6.2L7.2 8.2L4.8 10.2M8.4 10.2H11.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="square" stroke-linejoin="miter"/>',
  users:
    '<circle cx="6" cy="5.5" r="2.2" stroke="currentColor" stroke-width="1.6"/><path d="M2.2 13C2.5 10.8 4 9.5 6 9.5C8 9.5 9.5 10.8 9.8 13M10.5 4C11.7 4.2 12.5 5 12.5 6C12.5 7 11.7 7.8 10.5 8M11.5 10C12.8 10.4 13.6 11.4 13.8 13" stroke="currentColor" stroke-width="1.6" stroke-linecap="square"/>',
};

export function icon(name: IconName, size = 16): string {
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 16 16" fill="none">${ICON_BODY[name]}</svg>`;
}

export function iconFragment(name: IconName): string {
  return ICON_BODY[name];
}
