import fs from 'fs';

const file = 'd:/inhouse/inhouse/apps/web/src/app/saved/page.tsx';
let content = fs.readFileSync(file, 'utf8');

// Imports
content = content.replace('import Link from "next/link";', 'import Link from "next/link";\nimport { useTranslations } from "next-intl";');

// Hook
content = content.replace('const router = useRouter();', 'const router = useRouter();\n  const t = useTranslations("saved");');

// Replacements
content = content.replace(
    `<span className="material-symbols-outlined text-sm">refresh</span>`,
    `<span className="material-symbols-outlined text-sm">{"refresh"}</span>`
);
content = content.replace(
    `<span>Start New Send</span>`,
    `<span>{t("startNew")}</span>`
);
content = content.replace(
    `<span className="relative z-10">Confirm</span>`,
    `<span className="relative z-10">{t("confirm")}</span>`
);
content = content.replace(
    `<span className="relative z-10">Cancel</span>`,
    `<span className="relative z-10">{t("cancel")}</span>`
);
content = content.replace(
    `<span className="material-symbols-outlined text-sm relative z-10">delete_sweep</span>`,
    `<span className="material-symbols-outlined text-sm relative z-10">{"delete_sweep"}</span>`
);
content = content.replace(
    `<span className="relative z-10">Clear All</span>`,
    `<span className="relative z-10">{t("clearAll")}</span>`
);
content = content.replace(
    `<div className="col-span-5">Peer</div>`,
    `<div className="col-span-5">{t("peer")}</div>`
);
content = content.replace(
    `<div className="col-span-2">Status</div>`,
    `<div className="col-span-2">{t("status")}</div>`
);
content = content.replace(
    `<div className="hidden md:block md:col-span-3">Saved At</div>`,
    `<div className="hidden md:block md:col-span-3">{t("savedAt")}</div>`
);
content = content.replace(
    `<div className="col-span-5 md:col-span-2 text-right">Actions</div>`,
    `<div className="col-span-5 md:col-span-2 text-right">{t("actions")}</div>`
);
content = content.replace(
    `<span className="material-symbols-outlined text-sm">north_east</span>`,
    `<span className="material-symbols-outlined text-sm">{"north_east"}</span>`
);
content = content.replace(
    `<span className="material-symbols-outlined text-sm">notifications_active</span>`,
    `<span className="material-symbols-outlined text-sm">{"notifications_active"}</span>`
);
content = content.replace(
    `<span className="material-symbols-outlined text-[16px]">delete</span>`,
    `<span className="material-symbols-outlined text-[16px]">{"delete"}</span>`
);


fs.writeFileSync(file, content);
console.log('Successfully patched saved/page.tsx');
