import fs from 'fs';

const file = 'd:/inhouse/inhouse/apps/web/src/app/status/page.tsx';
let content = fs.readFileSync(file, 'utf8');

// Imports
content = content.replace('import { useState, useEffect, useCallback, useMemo } from "react";', 'import { useState, useEffect, useCallback, useMemo } from "react";\nimport { useTranslations } from "next-intl";');

// Hook
content = content.replace('export default function StatusPage() {', 'export default function StatusPage() {\n  const t = useTranslations("status");');

// Replacements
content = content.replace(
    `System Monitor\n              </h1>`,
    `{t("systemMonitor")}\n              </h1>`
);
content = content.replace(
    `System<span className="text-primary font-light">Status</span>`,
    `{t("system")}<span className="text-primary font-light">{t("status")}</span>`
);
content = content.replace(
    `Real-time monitoring of P2P infrastructure and services\n            </p>`,
    `{t("realTime")}\n            </p>`
);
content = content.replace(
    `schedule</span>`,
    `{"schedule"}</span>`
);
content = content.replace(
    `refresh\n                    </span>`,
    `{"refresh"}\n                    </span>`
);
content = content.replace(
    `Checking network status...\n              </p>`,
    `{t("checking")}\n              </p>`
);
content = content.replace(
    `error\n                    </span>`,
    `{"error"}\n                    </span>`
);
content = content.replace(
    `System Offline\n                    </h3>`,
    `{t("systemOffline")}\n                    </h3>`
);
content = content.replace(
    `Unable to connect to signaling server\n                    </p>`,
    `{t("unableToConnect")}\n                    </p>`
);
content = content.replace(
    `Offline\n                  </span>`,
    `{t("offline")}\n                  </span>`
);
content = content.replace(
    `check_circle\n                        </span>`,
    `{"check_circle"}\n                        </span>`
);
content = content.replace(
    `All Systems Operational\n                        </h3>`,
    `{t("allSystemsOperational")}\n                        </h3>`
);
content = content.replace(
    `Last checked: {lastChecked ? lastChecked.toLocaleTimeString() : "Never"}`,
    `{t("lastChecked")}{lastChecked ? lastChecked.toLocaleTimeString() : "Never"}`
);

fs.writeFileSync(file, content);
console.log('Successfully patched status/page.tsx');
