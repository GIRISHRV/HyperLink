import fs from 'fs';

const file = 'd:/inhouse/inhouse/apps/web/src/app/receive/page.tsx';
let content = fs.readFileSync(file, 'utf8');

// Imports
content = content.replace('import { useRouter } from "next/navigation";', 'import { useRouter } from "next/navigation";\nimport { useTranslations } from "next-intl";');

// Hook
content = content.replace('const router = useRouter();', 'const router = useRouter();\n  const t = useTranslations("receive");');

// Replacements
content = content.replace(
    `Receiver <span className="text-primary">Monitor</span>`,
    `{t("receiver")} <span className="text-primary">{t("monitor")}</span>`
);
content = content.replace(
    `<span className="material-symbols-outlined text-sm">lock</span>`,
    `<span className="material-symbols-outlined text-sm">{"lock"}</span>`
);
content = content.replace(
    `<span>Secure end-to-end peer-to-peer file transfer in progress.</span>`,
    `<span>{t("secureInfo")}</span>`
);
content = content.replace(
    `<span className="material-symbols-outlined text-[16px] text-primary">analytics</span>`,
    `<span className="material-symbols-outlined text-[16px] text-primary">{"analytics"}</span>`
);
content = content.replace(
    `Live Diagnostics`,
    `{t("liveDiagnostics")}`
);
content = content.replace(
    `Connected\n                      </span>`,
    `{t("connected")}\n                      </span>`
);
content = content.replace(
    `Receive File\n                        </h1>`,
    `{t("title")}\n                        </h1>`
);
content = content.replace(
    `Share your receiver code and keep this tab open for incoming transfers.`,
    `{t("shareCode")}`
);
content = content.replace(
    `{myPeerId ? "Receiver ready" : "Initializing endpoint"}`,
    `{myPeerId ? t("receiverReady") : t("initializingEndpoint")}`
);
content = content.replace(
    `Tunnel Security\n                        </p>`,
    `{t("tunnelSecurity")}\n                        </p>`
);
content = content.replace(
    `End-to-end encrypted`,
    `{t("e2e")}`
);
content = content.replace(
    `Connection Health\n                        </p>`,
    `{t("connectionHealth")}\n                        </p>`
);
content = content.replace(
    `{myPeerId ? "Ready for sender" : "Initializing"}`,
    `{myPeerId ? t("readyForSender") : t("initializing")}`
);
content = content.replace(
    `Incoming Queue\n                        </h3>`,
    `{t("incomingQueue")}\n                        </h3>`
);
content = content.replace(
    `State: {transferState.status}`,
    `{t("state")}{transferState.status}`
);
content = content.replace(
    `wifi_tethering\n                            </span>`,
    `{"wifi_tethering"}\n                            </span>`
);
content = content.replace(
    `Waiting for Sender\n                          </h3>`,
    `{t("waitingForSender")}\n                          </h3>`
);
content = content.replace(
    `Keep this screen open while the sender connects.`,
    `{t("keepOpen")}`
);
content = content.replace(
    `Retry Connection\n                          </button>`,
    `{t("retryConnection")}\n                          </button>`
);
content = content.replace(
    `Enable Compatibility Mode\n                            </button>`,
    `{t("enableCompatibility")}\n                            </button>`
);
content = content.replace(
    `cancel\n                                </span>`,
    `{"cancel"}\n                                </span>`
);
content = content.replace(
    `Transfer Cancelled\n                                </p>`,
    `{t("transferCancelled")}\n                                </p>`
);
content = content.replace(
    `Cancelled\n                                </p>`,
    `{t("cancelled")}\n                                </p>`
);
content = content.replace(
    `Ready for New Transfer\n                          </button>`,
    `{t("readyForNew")}\n                          </button>`
);
content = content.replace(
    `<span>Connection Details</span>`,
    `<span>{t("connectionDetails")}</span>`
);
content = content.replace(
    `expand_more</span>`,
    `{"expand_more"}</span>`
);

fs.writeFileSync(file, content);
console.log('Successfully patched receive/page.tsx');
