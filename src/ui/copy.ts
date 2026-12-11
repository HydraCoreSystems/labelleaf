import { FREE_LABELS } from "../core/counter";
// Every word the grower reads in the app. House rules: plain words, short
// sentences, US spelling, and no dash or hyphen characters. A test reads this
// whole file's output and fails if a dash slips in.

export const COPY = {
  appName: "LabelLeaf",

  queue: {
    title: "Your labels",
    empty: (kewGroups: number) =>
      `Prints plant labels on Avery 8257 and Avery 5160 sheets, US Letter, 30 labels to a sheet. The first 30 labels you print are free. You need a printer that can print from this phone. Names are checked against Kew for ${kewGroups} plant groups. Any other name stays exactly as you type it.`,
    emptyTitle: "Your bench is clear",
    reorder: "Drag to reorder",
    moveTitle: "Move this label",
    moveUp: "Move up",
    moveDown: "Move down",
    add: "Add a name",
    print: "Print labels",
    export: "Export spreadsheet",
    clear: "Clear all",
    clearTitle: "Clear all labels?",
    clearBody: "This removes every label from the list. It cannot be undone.",
    cancel: "Cancel",
    settings: "Settings",
    edit: "Edit",
    cuttings: "Cuttings",
    up: "Up",
    down: "Down",
    remove: "Remove",
    count: (n: number) => (n === 1 ? "1 label" : `${n} labels`),
    exportFailed: "The spreadsheet could not be shared. Try again.",
    tooLongOne: "Too long for the label. Shorten the name.",
    charsOne: "A character here cannot be printed and will show as a question mark.",
    charsMany: (n: number) => `${n} labels have a character that prints as a question mark. Look for the red note.`,
    duplicate: "Duplicate",
    feedbackPlay: "Rate or report a problem on Google Play",
    tooLongMany: (n: number) => `${n} labels are too long. Look for the red note.`,
    exportTitle: "LabelLeaf labels",
  },

  add: {
    titleNew: "Add a name",
    titleEdit: "Edit a name",
    prompt: "Type the plant name",
    placeholder: "hoya carnosa krimson queen",
    help: "Type it your way. Pick a suggestion, or keep it exactly as you typed it.",
    kewBoundary: (kewGroups: number) =>
      `Kew checking covers ${kewGroups} plant groups. A name outside them is never changed, only tidied for capital letters and quotes.`,
    suggestions: "Suggestions",
    keep: "Keep exactly as typed",
    nothing: "Start typing to see suggestions.",
    save: "Save",
    keepNote: "You can always keep a name exactly as you typed it.",
    removeFromList: "Remove from list",
    previewTitle: "How it will look",
  },

  badge: {
    format: "Format",
    kew: "Kew",
    cultivar: "Cultivar register",
  },

  cuttings: {
    title: "Add cuttings",
    howMany: "How many cuttings",
    full: "This plant has used every mark from C01 to C99. No more cutting labels fit.",
    startAt: "First mark number",
    help: "Each cutting gets its own label with its own mark, like C08.",
    add: "Add labels",
    fewer: "Fewer",
    more: "More",
    lower: "Lower",
    higher: "Higher",
    chipCaption: (count: number, last: string | number) =>
      count === 1 ? `1 label. Its mark is ${last}.` : `${count} labels. The last mark is ${last}.`,
    marks: (first: number, last: number) => {
      const m = (n: number) => `C${String(n).padStart(2, "0")}`;
      return first === last ? `This makes ${m(first)}.` : `This makes ${m(first)} to ${m(last)}.`;
    },
  },

  recovery: {
    title: "About your saved labels",
    damaged: "Your saved list could not be read. LabelLeaf kept a copy of it and started a new list.",
    repaired: (n: number) => `${n} saved ${n === 1 ? "label" : "labels"} could not be read and ${n === 1 ? "was" : "were"} set aside. The rest of your list is here.`,
    unreadable: "Your phone would not let LabelLeaf read your saved list. Nothing has been changed. Close the app and open it again. Until then, changes are not saved.",
    saveFailed: "Your last change could not be saved. Check that your phone has free space, then try again.",
    ok: "OK",
  },

  print: {
    title: "Print",
    quantity: "Copies of this label",
    quantityHelp: "Prints this label once for each copy, in a row on the sheet.",
    fitFirst: (n: number) => `Print the first ${n} labels`,
    fitHelp: (n: number, have: number) => `This list has ${n} labels and ${have} free labels are left. You can print the first ${have} now.`,
    tooLongRun: (n: number) => `${n} labels in this run are too long for the label and will run past the edge.`,
    charsRun: (n: number) => `${n} labels in this run have a character that prints as a question mark.`,
    template: "Label sheet",
    notReady: "Not ready to print yet. This sheet's layout has not been set up. Pick another sheet.",
    start: "Where to start on the sheet",
    startHelp: "Tap the first free slot. Slots before it stay blank.",
    whole: "Whole list",
    one: "One label",
    pickOne: "Tap the label to print",
    plan: (count: number, start: number, blanks: number) =>
      blanks === 0
        ? `${count} ${count === 1 ? "label" : "labels"}, starting at slot ${start}.`
        : `${count} ${count === 1 ? "label" : "labels"}, starting at slot ${start}. ${blanks} ${blanks === 1 ? "slot stays" : "slots stay"} blank.`,
    legendBlank: "Blank",
    legendFill: "Prints",
    legendEmpty: "Unused",
    button: "Print",
    working: "Making your sheet",
    noLabels: "Add a name first.",
    failed: "Printing did not start. Try again.",
    waiting: "An earlier print is still waiting or has failed. Open its print notification to restart or cancel it, then print again.",
    tipTitle: "Before you print",
    tip: "Load the label sheet with the sticky side where your printer expects it.",
    calibrateFirstTitle: "Check alignment first",
    calibrateFirst: "Print the test sheet on plain paper and hold it against a label sheet in the light. It takes a minute and saves a sheet of labels.",
    calibrateFirstButton: "Check alignment",
    buttonUnchecked: "Print without checking",
    // Each part is [words, bold].
    actualSize: [
      ["Print at ", false],
      ["100 percent", true],
      [". Choose ", false],
      ["Actual Size", true],
      [" and turn off Fit to Page.", false],
    ] as readonly (readonly [string, boolean])[],
    // Android names only what its print window is known to show, and asks for 100 percent only if a scale choice is there.
    actualSizeAndroid: [
      ["Set the paper size to ", false],
      ["Letter", true],
      [". If your print window offers a scale or fit choice, set it to ", false],
      ["100 percent", true],
      [" and turn Fit to Page off.", false],
    ] as readonly (readonly [string, boolean])[],
    calibrate: "Calibrate",
    freeLeft: (n: number) => (n === 1 ? "1 free label left." : `${n} free labels left.`),
  },

  paywall: {
    title: "LabelLeaf Unlimited",
    // needed is the size of the run that was blocked, left is what the free count still holds.
    body: (left: number, needed: number | null) =>
      needed === null && left > 0
        ? `Your first ${FREE_LABELS} printed labels are free and you have ${left} left. LabelLeaf Unlimited removes the limit.`
        : needed === null
        ? `Your first ${FREE_LABELS} printed labels were free. Keep printing with a plan.`
        : `Your first ${FREE_LABELS} printed labels were free. This run has ${needed} and you have ${left} left. Keep printing with a plan.`,
    everything: "Every feature works the same, free or not.",
    kept: "Your queue and your names stay exactly as they are.",
    monthly: "Monthly",
    annual: "Yearly",
    buy: "Choose",
    notNow: "Not now",
    storeDown: "The store could not be reached. Your labels and your count are safe. Try again in a moment.",
    tryAgain: "Try again",
    restore: "Restore purchases",
    restoring: "Checking",
    planGone: "Google Play did not offer that plan just now. Nothing was charged. Try again in a moment.",
    planMissing: (names: string[]) => `The ${names.join(" and ")} plan is not available right now, so only part of the offer is shown. Try again later to see all plans.`,
    nothingToRestore: "No active plan was found to restore.",
    terms: [
      "Payment is charged to your Apple Account at confirmation of purchase.",
      "A subscription renews automatically unless it is turned off at least 24 hours before the end of the current period.",
      "Your account is charged for renewal within 24 hours before the end of the current period.",
      "Manage or cancel any time in your Apple Account settings.",
    ],
    termsPlay: [
      "Payment is charged to your Google Play account at confirmation of purchase.",
      "A subscription renews automatically unless you cancel it before the end of the current period.",
      "Manage or cancel any time in your Google Play subscriptions.",
    ],
    termsLink: "Terms of use",
    privacyLink: "Privacy policy",
    perYear: (price: string) => `${price} a year`,
    perMonth: (price: string) => `${price} a month`,
  },

  plan: {
    title: "Your plan",
    free: (left: number) => `Free plan. ${left} of ${FREE_LABELS} free labels left.`,
    active: "LabelLeaf Unlimited is active. Print as many labels as you like.",
    manage: "Manage subscription",
    upgrade: "See Unlimited plans",
  },

  calibrate: {
    title: "Calibrate",
    intro: "Print the test sheet on plain paper. Hold it against a label sheet to the light. Each cross should sit in the middle of a label.",
    step1: "Print the test sheet.",
    step2: "If a cross sits off center, tap the buttons to move it toward the middle of the label.",
    step3: "Print again until they land in the middle. LabelLeaf remembers your numbers.",
    printTest: "Print test sheet",
    looksRight: "These numbers are right. Save them.",
    reset: "Go back to the starting numbers",
    sideways: "Sideways",
    vertical: "Up and down",
    moveLeft: "Move left",
    moveRight: "Move right",
    moveUp: "Move up",
    moveDown: "Move down",
    current: "Where the crosses are now",
    axes: "Left and right move it sideways. Up and down move it up and down.",
    steps: "Three steps",
    heading: "LabelLeaf test sheet",
    notReady: "This sheet cannot print yet, so it cannot be calibrated. Pick another sheet in Print.",
    failed: "The test sheet did not start. Try again.",
    limitReached: (inches: string) => `That is as far as it moves, ${inches} inch from the middle. If the crosses still sit off, check the paper size and Actual Size in the print window.`,
    printersTitle: "Your printers",
    printersHelp: "Name this printer to keep its numbers. Pick a name later to switch back to them.",
    printerName: "Printer name",
    printerNamePlaceholder: "For example, Office laser",
    printerSave: "Save these numbers for this printer",
    printerUse: (name: string) => `Use ${name}`,
    printerRemove: (name: string) => `Remove ${name}`,
    printerActive: (name: string) => `Now using the numbers saved for ${name}.`,
    printerFull: "You can keep up to 8 printers. Remove one to add another.",
  },

  settings: {
    title: "Settings",
    benchTitle: "Your bench",
    usualGenus: "Your usual genus",
    usualGenusHelp: "Optional. When you type just a species, LabelLeaf suggests this genus. It never adds it for you.",
    usualGenusPlaceholder: "For example, Hoya",
    guidanceTitle: "Which labels to use",
    guidance: "Paper labels are for dry benches and sale day. Wet benches want weatherproof label stock.",
    dataTitle: "Name checking",
    kewNone: "Kew names are not loaded yet. Names stay as you type them.",
    kewSome: (genera: string[], version: string | null) =>
      `Kew names are loaded for ${genera.join(", ")}${version ? `. Version ${version}.` : "."}`,
    kewVersion: (version: string | null) => (version ? `Kew names version: ${version}.` : "Kew names are not loaded yet."),
    registerSome: (genera: string[]) => `Cultivar registers are loaded for ${genera.join(", ")}.`,
    privacy: "Everything stays on this phone. There is no account and no server.",
    backupTitle: "Back up your work",
    backupHelp:
      "Saves your queue, cutting marks, mother links, settings and calibration as a file you keep. Your free label count is not part of it.",
    backupExport: "Save a backup",
    backupImportHelp: "To restore, open your backup file, copy all of its text and paste it here.",
    backupImportPlaceholder: "Paste backup text",
    backupImport: "Restore from backup",
    backupDone: (n: number) => `Restored ${n} labels. Your earlier queue was replaced.`,
    backupDropped: (n: number) => ` ${n} damaged items were left out.`,
    backupBad: "That text is not a LabelLeaf backup, so nothing was changed.",
    backupNewer: "That backup comes from a newer LabelLeaf. Update the app first. Nothing was changed.",
    backupFailed: "The backup could not be shared. Nothing was changed.",
  },

  offers: {
    nothing: "No suggestions yet.",
  },
} as const;

/** "Right 0.03 in" style words, so no minus sign ever shows. */
export function describeOffset(xIn: number, yIn: number): { sideways: string; vertical: string } {
  const amount = (n: number) => Math.abs(n).toFixed(2);
  const side = xIn === 0 ? "Centered" : `${xIn > 0 ? "Right" : "Left"} ${amount(xIn)} in`;
  const vert = yIn === 0 ? "Centered" : `${yIn > 0 ? "Down" : "Up"} ${amount(yIn)} in`;
  return { sideways: side, vertical: vert };
}

/** Shorter words for the small center tile on the Calibrate screen. */
export function describeOffsetShort(xIn: number, yIn: number): { sideways: string; vertical: string } {
  const amount = (n: number) => Math.abs(n).toFixed(2);
  return {
    sideways: xIn === 0 ? "Centered" : `${xIn > 0 ? "Right" : "Left"} ${amount(xIn)}`,
    vertical: yIn === 0 ? "Centered" : `${yIn > 0 ? "Down" : "Up"} ${amount(yIn)}`,
  };
}

/** The paywall's legal lines in the words of the store that takes the payment. */
export const storeTerms = (platform: string): readonly string[] =>
  platform === "android" ? COPY.paywall.termsPlay : COPY.paywall.terms;

/** The print size instruction that matches the print window the phone really shows. */
export const printSizeParts = (platform: string) => (platform === "android" ? COPY.print.actualSizeAndroid : COPY.print.actualSize);
