import fs from 'fs';

const file = 'd:/inhouse/inhouse/apps/web/src/app/settings/page.tsx';
let content = fs.readFileSync(file, 'utf8');

// Imports
content = content.replace('import { useState, useEffect, useRef } from "react";', 'import { useState, useEffect, useRef } from "react";\nimport { useTranslations } from "next-intl";');

// Hook
content = content.replace('export default function SettingsPage() {', 'export default function SettingsPage() {\n  const t = useTranslations("settings");');

// Replacements
content = content.replace(
    `<span className="material-symbols-outlined text-[15px] opacity-70 group-hover:opacity-100 transition-opacity">security</span>`,
    `<span className="material-symbols-outlined text-[15px] opacity-70 group-hover:opacity-100 transition-opacity">{"security"}</span>`
);
content = content.replace(
    `<span className="material-symbols-outlined text-[15px] opacity-70 group-hover:opacity-100 transition-opacity">dashboard</span>`,
    `<span className="material-symbols-outlined text-[15px] opacity-70 group-hover:opacity-100 transition-opacity">{"dashboard"}</span>`
);
content = content.replace(
    `<span className="material-symbols-outlined text-[15px] opacity-70 group-hover:opacity-100 transition-opacity">report_problem</span>`,
    `<span className="material-symbols-outlined text-[15px] opacity-70 group-hover:opacity-100 transition-opacity">{"report_problem"}</span>`
);
content = content.replace(
    `<span className="material-symbols-outlined text-[15px] opacity-70 group-hover:opacity-100 transition-opacity">admin_panel_settings</span>`,
    `<span className="material-symbols-outlined text-[15px] opacity-70 group-hover:opacity-100 transition-opacity">{"admin_panel_settings"}</span>`
);
content = content.replace(
    `Configuration\n                </span>`,
    `{t("configuration")}\n                </span>`
);
content = content.replace(
    `Settings</h1>`,
    `{t("settings")}</h1>`
);
content = content.replace(
    `Customize your profile and manage your HyperLink account.\n              </p>`,
    `{t("customize")}\n              </p>`
);
content = content.replace(
    `Live Preview\n                </span>`,
    `{t("livePreview")}\n                </span>`
);
content = content.replace(
    `upload\n                      </span>`,
    `{"upload"}\n                      </span>`
);
content = content.replace(
    `download\n                      </span>`,
    `{"download"}\n                      </span>`
);
content = content.replace(
    `link</span>`,
    `{"link"}</span>`
);
content = content.replace(
    `person\n                  </span>`,
    `{"person"}\n                  </span>`
);
content = content.replace(
    `Display Name\n                    </label>`,
    `{t("displayName")}\n                    </label>`
);
content = content.replace(
    `Email Address\n                    </label>`,
    `{t("emailAddress")}\n                    </label>`
);
content = content.replace(
    `Avatar Icon\n                    </label>`,
    `{t("avatarIcon")}\n                    </label>`
);
content = content.replace(
    `Avatar Color\n                    </label>`,
    `{t("avatarColor")}\n                    </label>`
);
content = content.replace(
    `tune</span>`,
    `{"tune"}</span>`
);
content = content.replace(
    `volume_up\n                      </span>`,
    `{"volume_up"}\n                      </span>`
);
content = content.replace(
    `Sound Effects</p>`,
    `{t("soundEffects")}</p>`
);
content = content.replace(
    `Audio chimes</p>`,
    `{t("audioChimes")}</p>`
);
content = content.replace(
    `notifications\n                      </span>`,
    `{"notifications"}\n                      </span>`
);
content = content.replace(
    `Notifications</p>`,
    `{t("notifications")}</p>`
);
content = content.replace(
    `Desktop alerts</p>`,
    `{t("desktopAlerts")}</p>`
);
content = content.replace(
    `router\n                      </span>`,
    `{"router"}\n                      </span>`
);
content = content.replace(
    `Compatibility Mode</p>`,
    `{t("compatibilityMode")}</p>`
);
content = content.replace(
    `Force relay for strict firewalls</p>`,
    `{t("forceRelay")}</p>`
);
content = content.replace(
    `motion_photos_pause\n                      </span>`,
    `{"motion_photos_pause"}\n                      </span>`
);
content = content.replace(
    `Reduced Motion</p>`,
    `{t("reducedMotion")}</p>`
);
content = content.replace(
    `Minimize animation and transitions</p>`,
    `{t("minimizeAnimation")}</p>`
);
content = content.replace(
    `contrast\n                      </span>`,
    `{"contrast"}\n                      </span>`
);
content = content.replace(
    `High Contrast</p>`,
    `{t("highContrast")}</p>`
);
content = content.replace(
    `Boost text and boundary contrast</p>`,
    `{t("boostContrast")}</p>`
);
content = content.replace(
    `admin_panel_settings\n                  </span>`,
    `{"admin_panel_settings"}\n                  </span>`
);
content = content.replace(
    `radar</span>`,
    `{"radar"}</span>`
);
content = content.replace(
    `logout</span>`,
    `{"logout"}</span>`
);
content = content.replace(
    `Sign Out</span>`,
    `{t("signOut")}</span>`
);
content = content.replace(
    `delete_forever\n                  </span>`,
    `{"delete_forever"}\n                  </span>`
);
content = content.replace(
    `Permanently delete your account and all data. This action <span className="font-bold underline text-red-400">cannot be undone</span>.`,
    `{t("permanentlyDelete")} <span className="font-bold underline text-red-400">{t("cannotBeUndone")}</span>.`
);
content = content.replace(
    `Privacy Policy\n                  </a>`,
    `{t("privacyPolicy")}\n                  </a>`
);
content = content.replace(
    `delete_forever\n                  </span>`,
    `{"delete_forever"}\n                  </span>`
);
content = content.replace(
    `Delete My Account</span>`,
    `{t("deleteMyAccount")}</span>`
);
content = content.replace(
    `save</span>`,
    `{"save"}</span>`
);
content = content.replace(
    `warning</span>`,
    `{"warning"}</span>`
);
content = content.replace(
    `Delete Account\n                    </h3>`,
    `{t("deleteAccount")}\n                    </h3>`
);
content = content.replace(
    `This will <strong className="text-white">permanently delete</strong> your account, profile data, and transfer history.`,
    `{t("thisWill")} <strong className="text-white">{t("permanentlyDeleteConfirm")}</strong> your account, profile data, and transfer history.`
);
content = content.replace(
    `Type <span className="text-red-400 font-mono font-bold bg-red-900/30 px-1 rounded">DELETE</span> to confirm.`,
    `{t("type")} <span className="text-red-400 font-mono font-bold bg-red-900/30 px-1 rounded">{t("deleteCode")}</span> to confirm.`
);
content = content.replace(
    `Cancel\n                    </button>`,
    `{t("cancel")}\n                    </button>`
);

fs.writeFileSync(file, content);
console.log('Successfully patched settings/page.tsx');
