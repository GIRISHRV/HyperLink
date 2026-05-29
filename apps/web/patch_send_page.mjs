import fs from 'fs';

const file = 'd:/inhouse/inhouse/apps/web/src/app/send/page.tsx';
let content = fs.readFileSync(file, 'utf8');

// Imports
content = content.replace('import { useSearchParams } from "next/navigation";', 'import { useSearchParams } from "next/navigation";\nimport { useTranslations } from "next-intl";');

// Hook
content = content.replace('const searchParams = useSearchParams();', 'const searchParams = useSearchParams();\n  const t = useTranslations("send");');

// Replacements
content = content.replace(
    `Send File\n                      </h1>`,
    `{t("sendFile")}\n                      </h1>`
);
content = content.replace(
    `Drop a file, add a receiver code, and start an encrypted transfer.`,
    `{t("dropFile")}`
);
content = content.replace(
    `Update pending\n                        </p>`,
    `{t("updatePending")}\n                        </p>`
);
content = content.replace(
    `<span>Connection Details</span>`,
    `<span>{t("connectionDetails")}</span>`
);
content = content.replace(
    `<span className="material-symbols-outlined text-base">expand_more</span>`,
    `<span className="material-symbols-outlined text-base">{"expand_more"}</span>`
);
content = content.replace(
    `hourglass_empty\n                  </span>`,
    `{"hourglass_empty"}\n                  </span>`
);
content = content.replace(
    `Processing...</h3>`,
    `{t("processing")}</h3>`
);
content = content.replace(
    `Reading files from folder</p>`,
    `{t("readingFiles")}</p>`
);
content = content.replace(
    `folder_zip\n                  </span>`,
    `{"folder_zip"}\n                  </span>`
);
content = content.replace(
    `Compressing...</h3>`,
    `{t("compressing")}</h3>`
);
content = content.replace(
    `Preparing your files for transfer\n                </p>`,
    `{t("preparing")}\n                </p>`
);
content = content.replace(
    `Cancel\n                </button>`,
    `{t("cancel")}\n                </button>`
);
content = content.replace(
    `sync\n                  </span>`,
    `{"sync"}\n                  </span>`
);
content = content.replace(
    `Connecting...</h3>`,
    `{t("connecting")}</h3>`
);
content = content.replace(
    `Establishing peer-to-peer connection\n                </p>`,
    `{t("establishing")}\n                </p>`
);
content = content.replace(
    `Waiting for Receiver\n                </h3>`,
    `{t("waitingForReceiver")}\n                </h3>`
);
content = content.replace(
    `File offer sent to peer</p>`,
    `{t("fileOfferSent")}</p>`
);
content = content.replace(
    `Waiting for \n                  <span `,
    `{t("waitingFor")} \n                  <span `
);
content = content.replace(
    `Cancel Offer\n                </button>`,
    `{t("cancelOffer")}\n                </button>`
);
content = content.replace(
    `Sender <span className="text-primary">Monitor</span>`,
    `{t("sender")} <span className="text-primary">{t("monitor")}</span>`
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
    `cancel\n                                </span>`,
    `{"cancel"}\n                                </span>`
);
content = content.replace(
    `Transfer Cancelled</p>`,
    `{t("transferCancelled")}</p>`
);
content = content.replace(
    `Ready for New Transfer\n                </button>`,
    `{t("readyForNew")}\n                </button>`
);
content = content.replace(
    `Preparing transfer...\n            </p>`,
    `{t("preparingTransfer")}\n            </p>`
);

fs.writeFileSync(file, content);
console.log('Successfully patched send/page.tsx');
