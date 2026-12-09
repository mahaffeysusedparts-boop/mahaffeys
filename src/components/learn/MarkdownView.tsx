import type { Inline } from "./markdown";
import { parseMarkdown } from "./markdown";

function InlineText({ items }: { items: Inline[] }) {
  return <>{items.map((item, index) => {
    if (item.type === "strong") return <strong key={index} className="font-bold text-white print:text-black">{item.text}</strong>;
    if (item.type === "em") return <em key={index}>{item.text}</em>;
    if (item.type === "code") return <code key={index} className="rounded bg-slate-800 px-1 py-0.5 text-[0.9em] print:bg-slate-100">{item.text}</code>;
    if (item.type === "link") return <a key={index} href={item.href} target="_blank" rel="noreferrer" className="font-semibold text-emerald-300 underline print:text-black">{item.text}</a>;
    return <span key={index}>{item.text}</span>;
  })}</>;
}

export function MarkdownView({ source }: { source: string }) {
  const blocks = parseMarkdown(source);
  return (
    <div className="space-y-3 text-base leading-relaxed text-slate-100">
      {blocks.map((block, index) => {
        if (block.type === "heading" && block.level === 2) return <h2 key={index} className="pt-2 text-xl font-black text-white print:text-black"><InlineText items={block.inlines} /></h2>;
        if (block.type === "heading") return <h3 key={index} className="pt-1 text-lg font-bold text-emerald-200 print:text-black"><InlineText items={block.inlines} /></h3>;
        if (block.type === "quote") return <blockquote key={index} className="border-l-4 border-amber-500 pl-3 text-amber-100 print:text-black"><InlineText items={block.inlines} /></blockquote>;
        if (block.type === "rule") return <hr key={index} className="border-slate-700" />;
        if (block.type === "list") {
          const ListTag = block.ordered ? "ol" : "ul";
          return (
            <ListTag key={index} className={`space-y-2 pl-5 ${block.ordered ? "list-decimal" : "list-disc"}`}>
              {block.items.map((item, itemIndex) => <li key={itemIndex}><InlineText items={item} /></li>)}
            </ListTag>
          );
        }
        return <p key={index}><InlineText items={block.inlines} /></p>;
      })}
    </div>
  );
}
