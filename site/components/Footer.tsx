import { getMetadata } from "@/lib/content";
import { GithubIcon } from "@/components/icons";

const SECTION_LINKS = [
  { href: "#how", label: "工作原理" },
  { href: "#features", label: "核心能力" },
  { href: "#videos", label: "演示视频" },
  { href: "#pipeline", label: "技术架构" },
  { href: "#faq", label: "常见问题" },
];

export default function Footer() {
  const meta = getMetadata();
  return (
    <footer className="border-t border-white/5 py-14">
      <div className="mx-auto max-w-6xl px-6">
        {/* 三列：品牌 / 产品区块 / 资源 */}
        <div className="grid grid-cols-1 gap-10 sm:grid-cols-2 lg:grid-cols-[1.4fr,1fr,1fr]">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-400 to-violet-500 font-mono text-xs font-bold text-black">
                A
              </span>
              <span className="font-mono text-sm font-semibold">
                {meta.name} <span className="text-zinc-500">{meta.version}</span>
              </span>
            </div>
            <p className="mt-4 max-w-sm text-sm leading-6 text-zinc-500">
              {meta.description}
            </p>
          </div>

          <div>
            <h4 className="font-mono text-xs tracking-widest text-zinc-500">产品区块</h4>
            <ul className="mt-4 flex flex-col gap-2.5">
              {SECTION_LINKS.map((l) => (
                <li key={l.href}>
                  <a
                    href={l.href}
                    className="text-sm text-zinc-400 transition-colors hover:text-white"
                  >
                    {l.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h4 className="font-mono text-xs tracking-widest text-zinc-500">资源</h4>
            <ul className="mt-4 flex flex-col gap-2.5">
              <li>
                <a
                  href={meta.links.github}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 text-sm text-zinc-400 transition-colors hover:text-white"
                >
                  <GithubIcon className="h-4 w-4" />
                  GitHub 仓库
                </a>
              </li>
              <li>
                <a
                  href={`${meta.links.github}/issues`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm text-zinc-400 transition-colors hover:text-white"
                >
                  问题反馈
                </a>
              </li>
              <li>
                <a
                  href={`${meta.links.github}/releases`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm text-zinc-400 transition-colors hover:text-white"
                >
                  版本发布
                </a>
              </li>
              <li>
                <a href="#demo" className="text-sm text-zinc-400 transition-colors hover:text-white">
                  在线体验
                </a>
              </li>
            </ul>
          </div>
        </div>

        {/* 底栏 */}
        <div className="mt-12 flex flex-col items-center justify-between gap-3 border-t border-white/5 pt-6 text-xs text-zinc-600 sm:flex-row">
          <span>© 2026 {meta.name} · 腾讯云托管</span>
          <a
            href="https://beian.miit.gov.cn/"
            target="_blank"
            rel="noopener noreferrer"
            className="transition-colors hover:text-zinc-400"
          >
            {/* 上线后替换为实际 ICP 备案号 */}
            ICP 备案号待填写
          </a>
        </div>
      </div>
    </footer>
  );
}
