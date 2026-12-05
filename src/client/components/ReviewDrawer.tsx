import React, { useState } from 'react';
import { CheckCircle2, MapPin, RotateCcw, Send, Trash2, X } from 'lucide-react';
import type { AnnotationCategory, DesignOption, ReviewAnnotation } from '@shared/schema';

interface ReviewDrawerProps {
  option: DesignOption;
  selectedPinId?: string;
  onClose: () => void;
  onJumpToPin: (pin: ReviewAnnotation) => void;
  onReply: (pinId: string, body: string) => void;
  onToggleStatus: (pinId: string) => void;
  onDeletePin: (pinId: string) => void;
  onAddQuickPin: (title: string, body: string, category: AnnotationCategory) => void;
}

export const ReviewDrawer: React.FC<ReviewDrawerProps> = ({
  option,
  selectedPinId,
  onClose,
  onJumpToPin,
  onReply,
  onToggleStatus,
  onDeletePin,
  onAddQuickPin,
}) => {
  const [filter, setFilter] = useState<'all' | 'open' | 'resolved'>('all');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [newTitle, setNewTitle] = useState('');
  const [newBody, setNewBody] = useState('');
  const [newCategory, setNewCategory] = useState<AnnotationCategory>('design');

  const pins = option.annotations.filter(
    (p) => filter === 'all' || p.status === filter
  );

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    onAddQuickPin(newTitle.trim(), newBody.trim(), newCategory);
    setNewTitle('');
    setNewBody('');
  };

  return (
    <aside className="no-print w-80 shrink-0 bg-[#131820] border-l border-slate-800 flex flex-col overflow-hidden">
      <div className="px-3.5 py-2.5 border-b border-slate-800 flex items-center justify-between">
        <div>
          <div className="text-xs font-semibold text-slate-100">Review Pins &amp; Redlines</div>
          <div className="text-[10px] text-slate-400">
            Readable &amp; actionable by MCP agents
          </div>
        </div>
        <button onClick={onClose} className="p-1 text-slate-400 hover:text-white">
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Filter Bar */}
      <div className="px-3 py-2 border-b border-slate-800 flex items-center gap-1 text-[11px]">
        {(['all', 'open', 'resolved'] as const).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-2.5 py-1 rounded capitalize ${
              filter === f
                ? 'bg-slate-800 text-amber-300 font-semibold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      {/* Pin Thread List */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
        {pins.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            No {filter === 'all' ? '' : filter} review pins on this option yet. Click{' '}
            <strong className="text-slate-300">Drop Pin</strong> on the Floor Plan or Wall Elevation, or add a note below.
          </div>
        ) : (
          pins.map((pin) => {
            const isSelected = pin.id === selectedPinId;
            return (
              <div
                key={pin.id}
                className={`rounded-xl border p-3 transition ${
                  isSelected
                    ? 'bg-slate-900 border-amber-500/60'
                    : 'bg-slate-900/60 border-slate-800'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    onClick={() => onJumpToPin(pin)}
                    className="flex items-center gap-2 text-left min-w-0 group"
                  >
                    <span
                      className={`w-5 h-5 rounded-full text-[10px] font-mono-arch font-bold flex items-center justify-center shrink-0 ${
                        pin.status === 'resolved'
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-orange-500 text-slate-950'
                      }`}
                    >
                      {pin.number}
                    </span>
                    <span className="text-xs font-semibold text-slate-100 group-hover:text-amber-300 truncate">
                      {pin.title}
                    </span>
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={() => onToggleStatus(pin.id)}
                      title={pin.status === 'resolved' ? 'Reopen' : 'Mark Resolved'}
                      className="p-1 rounded text-slate-400 hover:text-emerald-400"
                    >
                      {pin.status === 'resolved' ? (
                        <RotateCcw className="w-3.5 h-3.5" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      onClick={() => onDeletePin(pin.id)}
                      title="Delete pin"
                      className="p-1 rounded text-slate-500 hover:text-rose-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="mt-1 flex items-center gap-2 text-[10px] font-mono-arch text-slate-500">
                  <span className="uppercase text-sky-400">{pin.category}</span>
                  <span>·</span>
                  <span className="flex items-center gap-0.5">
                    <MapPin className="w-2.5 h-2.5" />
                    {pin.view === 'elevation' ? `Elev (${pin.wallId})` : 'Floor Plan'}
                  </span>
                </div>

                {pin.body && (
                  <p className="mt-1.5 text-xs text-slate-300 leading-relaxed">{pin.body}</p>
                )}

                {pin.replies.length > 0 && (
                  <div className="mt-2 pt-2 border-t border-slate-800/90 space-y-1.5">
                    {pin.replies.map((r) => (
                      <div key={r.id} className="text-[11px] bg-slate-950/60 rounded p-2">
                        <span
                          className={`font-mono-arch text-[10px] uppercase font-bold ${
                            r.author === 'agent' ? 'text-amber-400' : 'text-sky-400'
                          }`}
                        >
                          {r.author}
                        </span>
                        <p className="text-slate-300 mt-0.5">{r.body}</p>
                      </div>
                    ))}
                  </div>
                )}

                {/* Reply Input */}
                <div className="mt-2 flex items-center gap-1.5">
                  <input
                    type="text"
                    value={replyDrafts[pin.id] ?? ''}
                    onChange={(e) =>
                      setReplyDrafts((d) => ({ ...d, [pin.id]: e.target.value }))
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && replyDrafts[pin.id]?.trim()) {
                        onReply(pin.id, replyDrafts[pin.id].trim());
                        setReplyDrafts((d) => ({ ...d, [pin.id]: '' }));
                      }
                    }}
                    placeholder="Add reply..."
                    className="flex-1 bg-slate-950 border border-slate-800 rounded px-2 py-1 text-[11px] text-slate-200 focus:outline-none focus:border-amber-500"
                  />
                  <button
                    onClick={() => {
                      if (!replyDrafts[pin.id]?.trim()) return;
                      onReply(pin.id, replyDrafts[pin.id].trim());
                      setReplyDrafts((d) => ({ ...d, [pin.id]: '' }));
                    }}
                    className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
                  >
                    <Send className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Quick Add Review Note */}
      <form
        onSubmit={handleQuickAdd}
        className="p-3 border-t border-slate-800 bg-[#10151c] space-y-2"
      >
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-mono-arch uppercase text-slate-400">
            New Review Comment
          </span>
          <select
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value as AnnotationCategory)}
            className="bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-[10px] text-slate-300"
          >
            <option value="design">Design</option>
            <option value="code">NKBA / Code</option>
            <option value="mep">MEP</option>
            <option value="cost">Cost</option>
            <option value="question">Question</option>
          </select>
        </div>
        <input
          type="text"
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          placeholder="Short title (e.g. Shift sink 6&quot; right)..."
          className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-xs text-slate-100"
        />
        <textarea
          rows={2}
          value={newBody}
          onChange={(e) => setNewBody(e.target.value)}
          placeholder="Details for review or MCP agent..."
          className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-slate-200 resize-none"
        />
        <button
          type="submit"
          className="w-full py-1.5 rounded-md bg-orange-500 hover:bg-orange-400 text-slate-950 font-semibold text-xs transition"
        >
          Add Review Pin
        </button>
      </form>
    </aside>
  );
};
