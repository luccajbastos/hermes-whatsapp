// WhatsApp Web's own (StyleX atomic) class names, so the agent's chat is drawn by WhatsApp's CSS
// and follows its theme. WhatsApp renames these when it ships a new UI: when the chat looks
// broken, re-capture them from a real chat (see docs/wa-dom.md) and update this file only.
//
// Captured: 2026-12-16, WhatsApp Business Web, English UI, dark theme.

export const WA = {
  // conversation column (#main) and its layers
  main: "x78zum5 xdt5ytf x5yr21d xyyilfv xlkovuz x1q80dvb",
  wallpaper: "x10l6tqk x13vifvy x1o0tod xh8yej3 x5yr21d x1fast2d x197sbye",
  header: "x1n2onr6 x9f619 x78zum5 x6s0dn4 xh8yej3 x185czh x1j6awrg x1te75w5 x1iygr5g x4eaejv xcock1l xl9llhp x1qj619r x1r9ni5o xb1pvdl x16uhe5s xdx6fka xvtqlqk x1s928wv x1h1zc6f x1280gxy xstzfhl x11iowje",
  headerInfo: "x1n2onr6 x78zum5 x6s0dn4 xkh2ocl x1iyjqo2 x1r8uery xeuugli xvtqlqk x101abm8 x1s73dr8 xbzw7fd x1iolzdw xdx6fka",
  headerAvatarWrap: "x47corl x1n2onr6 x1c4vz4f x2lah0s xdl72j9 x1n1b19v x78zum5 xdj266r",
  headerContent: "x47corl x78zum5 xdt5ytf x1iyjqo2 xl56j7k xeuugli",
  headerTitleRow: "x6s0dn4 x78zum5 xs83m0k xeuugli x6ikm8r x10wlt62",
  headerTitle: "x1iyjqo2 x6ikm8r x10wlt62 x1n2onr6 xlyipyv xuxw1ft x1rg5ohu xnpuxes",
  body: "x1n2onr6 x1vjfegm x1cqoux5 x14yy4lh",
  messages: "x10l6tqk x13vifvy x1o0tod xupqr0c x9f619 x78zum5 xdt5ytf xh8yej3 x5yr21d x6ikm8r x1rife3k xjbqb8w x1ewm37j",
  messagesPad: "x3psx0u x12xbjc7 x1c1uobl x1yjeaew xh8yej3 xquzyny xvc5jky x11t971q",

  // one message row
  rowItem: "x1n2onr6 xa0aww2",
  rowCol: "x78zum5 xdt5ytf",
  lineOut: "x78zum5 xdt5ytf x1hx0egp xh1vicy x1rzuvji x1wxbj4f xds8fti xuk3077 focusable-list-item x1klvx2g xahtqtb",
  lineIn: "x78zum5 xdt5ytf x1hx0egp x1h3r9g6 x1ld4j5a x1q6425o x1h2wzp9 x13bx8za xgmf7it xcjqink xg7f59e xxfb629 x141l45o x1n33gsf xa25jmb xg5uraw xt5wqpu x1utqab1 x1ijczrz xqxqsie x10amw33 x1cy8zhl focusable-list-item x1klvx2g xahtqtb",
  msgContainer: "x1liijdw xu342n7 xelbjmh x16pgt24 x14ug900 x1c4vz4f x2lah0s xdl72j9 x12lqup9 x17fgdl5 x1n2onr6 x1gx27l9 x14fraq8 x2nxwck xb3dwbw",
  bubbleOut: "x1liijdw xelbjmh x16pgt24 x1n2onr6 x12xzxwr x1g5lz36 x17un8ov xgdw1sx",
  bubbleIn: "xu342n7 xelbjmh x16pgt24 x1n2onr6 x12xzxwr x1ew7x2d x1bczwif xgdw1sx",
  textPadOut: "x9f619 x1hx0egp x1yrsyyn xodvfiu xct3hqd xwib8y2",
  textPadIn: "x9f619 x1hx0egp x1yrsyyn xf159sx xwib8y2 x7coems",
  textWrap: "x1n2onr6 x1mzt3pk x126k92a x6ikm8r x10wlt62",
  text: "x1f6kntn xjb2p0i x8r4c90 xo1l8bm x1ic7a3i xaopwdm x12xpedu xnpuxes selectable-text copyable-text",
  metaParentOut: "x1n2onr6 x1n327nk xtrg13t xhsvlbd x14z9mp xz62fqu x1wbi8v6",
  metaParentIn: "x1n2onr6 x1n327nk x18mqm2i xhsvlbd x14z9mp xz62fqu x1wbi8v6",
  meta: "x1bvqhpb xx3o462 xuxw1ft x78zum5 x6s0dn4 x12lo8hy x152skdk",
  metaTimeWrap: "x1rg5ohu x16dsc37",
  metaTime: "x193iq5w xeuugli x13faqbe x1vvkbs xt0psk2 x1fj9vlw xhslqc4 x1hx0egp x1pg5gke xjb2p0i xo1l8bm xl2ypbo x1ic7a3i xaopwdm",
  // invisible copy of the time at the end of the text, so the real (absolute) time never covers it
  timeSpacer: "x3nfvp2 xxymvpz xlshs6z xqtp20y xexx8yu x1uc92m x18d9i69 x181vq82 x12lo8hy x152skdk",
  timeSpacerTicks: "x1c4vz4f x2lah0s xn6xy2s",
  timeSpacerText: "x1c4vz4f x2lah0s",
  tailIn: "x1lliihq x18gnavp x10l6tqk x13vifvy x1xc55vz xupqr0c x7hj1vm x1l1cedg",

  // "Today" chip between days
  dayRow: "x141l45o x1h3r9g6 x1hx0egp x78zum5 x1q0g3np xl56j7k xscbp6u",
  dayChip: "x1n2onr6 x9f619 x1rg5ohu x1okw0bk x193iq5w x1tiyuxx x1nbhmlj x1iw51ew xde1mab xhslqc4 x2b8uid x1iyt1tq xrxyp3c xv0oops x1isl5vh xn8zj9a x1d403nt x12lqup9 x17fgdl5",
  dayText: "x140p0ai x1gufx9m x1s928wv xhkezso x1gmr53x x1cpjm7i x1fgarty x1943h6x x193iq5w xeuugli x13faqbe x1vvkbs x1lliihq x1fj9vlw xhslqc4 x1hx0egp x1pg5gke xjb2p0i x1s688f x1xwy06 xl2ypbo x1ic7a3i",

  // composer
  footer: "x1n2onr6 xhtitgo x9f619 x1okw0bk xo1ph6p xh8yej3 xexx8yu xyri2b x18d9i69 x1c1uobl x1wiwyrm",
  footerRow: "xnpuxes x1n2onr6 xhtitgo x9f619 x78zum5 x1q0g3np xuk3077 xjbqb8w x1wiwyrm xquzyny xvc5jky x11t971q copyable-area",
  composeBox: "x1n2onr6 x98rzlu xh8yej3 xeuugli x1gg8mnh",
  composePill: "x9f619 x12lumcd x1qrby5j xeuugli x6prxxf x1fcty0u x1fc57z9 xk7ee7b x1v8p93f x1o3jo1z x16stqrj xv5lvn5 x13fuv20 x18b5jzi x1q0q8m5 x1t7ytsu x178xt8z x1lun4ml xso031l xpilrb4 x1a2a7pz x13w7htt x78zum5 x123j3cw x1gabggj xs9asl8 xaso8d8 x1uvdrpn x14mko6t xcytdqz x1wiwyrm xt7dq6l x17m9png x91sizk x1vva9xg x1jfkl46 x6s0dn4 xkfubxc x1p0mfcu",
  composeInputWrap: "x1n2onr6 xh8yej3 xjdcl3y",
  composeInput: "x1hx0egp x6ikm8r x1odjw0f x1k6rcq7 x6prxxf",
  composeButtonSlot: "x9f619 x78zum5 x6s0dn4 xl56j7k xpvyfi4 x2lah0s x1c4vz4f x1fns5xo x1ba4aug x1c9tyrk xeusxvb x1pahc9y x1ertn4p x1pse0pq xpcyujq",

  // chat-list row (the agent "contact")
  cellRow: "x10l6tqk xh8yej3 x1g42fcv",
  cellFrame: "x1280gxy xlr9sxt xvvg52n xwd4zgb xq8v1ta x78zum5 x1q0g3np xy75621 x1hm9lzh x1sa5p1d x71s49j x1n2onr6 x1ypdohk x1ubxc9n xbmkbis x1yjtglu xiitwr3 x206yn3",
  cellAvatarCol: "x6s0dn4 x78zum5 x1c4vz4f x2lah0s x1y332i5 x18d9i69 xexx8yu x1n1b19v xbmws1g",
  cellMain: "x78zum5 xdl72j9 xdt5ytf x1iyjqo2 xl56j7k xeuugli x1n1b19v",
  cellTop: "x6s0dn4 x78zum5 xggjnk3 x1yc453h",
  cellTitle: "x14ug900 x78zum5 x1iyjqo2 x1jchvi3 xdod15v x6ikm8r x10wlt62 x1mzt3pk x1yc453h xo1l8bm",
  cellTitleText: "x1iyjqo2 x6ikm8r x10wlt62 x1n2onr6 xlyipyv xuxw1ft x1rg5ohu x1jchvi3 xjb2p0i xo1l8bm x17mssa0 x1ic7a3i xaopwdm xnpuxes",
  cellTime: "xhslqc4 x1c4vz4f x2lah0s x1pg5gke xdzw4kq x193iq5w x1xxsxie x7r5mf7 x6ikm8r x10wlt62 xlyipyv xuxw1ft",
  cellTimeText: "x140p0ai x1gufx9m x1s928wv xhkezso x1gmr53x x1cpjm7i x1fgarty x1943h6x x193iq5w xeuugli x13faqbe x1vvkbs x1lliihq x1fj9vlw xhslqc4 x1hx0egp x1pg5gke xjb2p0i xo1l8bm xl2ypbo x1ic7a3i xaopwdm",
  cellBottom: "x6s0dn4 xhslqc4 x78zum5 x1nxh6w3 x1fc57z9 xr9ek0c xisnujt",
  cellPreview: "xjbqb8w x1iyjqo2 x1f6kntn x1fc57z9 x6ikm8r x10wlt62 x1yc453h xlyipyv xuxw1ft xo1l8bm",
} as const;

/** Stable hooks (data-testid) in WhatsApp's own DOM, used to find things rather than to style them. */
export const WA_HOOKS = {
  chatTitle: '#main [data-testid="conversation-info-header-chat-title"]',
  messageRow: '#main [role="row"]',
  messageMenuButton: '[data-testid="icon-down-context"]',
  menu: '[role="menu"]',
  menuItem: '[role="menuitem"]',
  /** aria-label of the native "Forward" item, in the UI languages we expect */
  forwardLabel: /^(forward|encaminhar|reenviar)$/i,
} as const;
