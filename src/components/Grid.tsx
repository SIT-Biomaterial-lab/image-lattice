import type {
	Announcements,
	DragEndEvent,
	ScreenReaderInstructions,
	UniqueIdentifier,
} from "@dnd-kit/core";
import {
	closestCenter,
	DndContext,
	PointerSensor,
	useSensor,
	useSensors,
} from "@dnd-kit/core";
import {
	arrayMove,
	rectSortingStrategy,
	SortableContext,
	useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useAtomValue, useSetAtom } from "jotai";
import type { CSSProperties, ReactNode } from "react";
import Cell from "@/components/Cell";
import {
	cellsAtom,
	colsAtom,
	replaceCellsAtom,
	rowsAtom,
} from "@/state/gridAtoms";

// 読み上げソフト向けの案内 (dnd-kit の既定は英語)
const screenReaderInstructions: ScreenReaderInstructions = {
	draggable:
		"セルを並べ替えるには、スペースキーでつかみます。矢印キーで移動し、もう一度スペースキーを押すと置けます。Esc キーで取り消します。",
};

export function buildAnnouncements(
	positionOf: (id: UniqueIdentifier) => number,
): Announcements {
	const name = (id: UniqueIdentifier) => `セル ${positionOf(id)}`;
	return {
		onDragStart: ({ active }) => `${name(active.id)} をつかみました。`,
		onDragOver: ({ active, over }) =>
			over
				? `${name(active.id)} を ${name(over.id)} の位置に動かしました。`
				: `${name(active.id)} はどのセルの上にもありません。`,
		onDragEnd: ({ active, over }) =>
			over
				? `${name(active.id)} を ${name(over.id)} の位置に置きました。`
				: `${name(active.id)} を元の位置に戻しました。`,
		onDragCancel: ({ active }) =>
			`並べ替えを取り消しました。${name(active.id)} を元の位置に戻しました。`,
	};
}

function SortableItem({ id, children }: { id: string; children: ReactNode }) {
	const {
		attributes,
		listeners,
		setNodeRef,
		transform,
		transition,
		isDragging,
	} = useSortable({ id });
	const style: CSSProperties = {
		transform: CSS.Transform.toString(transform),
		transition,
		zIndex: isDragging ? 9999 : "auto",
		boxShadow: isDragging ? "0 1px 2px rgba(0, 0, 0, 0.2)" : "none",
	};
	return (
		<div
			data-id={id} // Add data-id attribute for testability
			ref={setNodeRef}
			style={style}
			{...attributes}
			{...listeners}
			className="border border-dashed border-gray-300 p-1.5 min-h-[120px] bg-[#fafafa]"
			onDragOver={(e) => e.preventDefault()}
		>
			{children}
		</div>
	);
}

export default function Grid() {
	const rows = useAtomValue(rowsAtom);
	const cols = useAtomValue(colsAtom);
	const N = rows * cols;

	const cells = useAtomValue(cellsAtom);
	const replaceCells = useSetAtom(replaceCellsAtom);

	const sensors = useSensors(useSensor(PointerSensor));

	const onDragEnd = (event: DragEndEvent) => {
		const { active, over } = event;
		if (!over) return;
		const copy = [...cells];
		const oldIndex = copy.findIndex((c) => c.id === String(active.id));
		const newIndex = copy.findIndex((c) => c.id === String(over.id));
		if (oldIndex === -1 || newIndex === -1) return;
		if (oldIndex === newIndex) return;
		const moved = arrayMove(copy, oldIndex, newIndex);
		while (moved.length < N) moved.push({ id: crypto.randomUUID() });
		if (moved.length > N) moved.length = N;
		replaceCells(moved);
	};

	const announcements = buildAnnouncements(
		(id) => cells.findIndex((c) => c.id === String(id)) + 1,
	);

	return (
		<DndContext
			sensors={sensors}
			accessibility={{ announcements, screenReaderInstructions }}
			collisionDetection={closestCenter}
			onDragEnd={onDragEnd}
		>
			<SortableContext
				items={cells.slice(0, N).map((c) => c.id)}
				strategy={rectSortingStrategy}
			>
				<div
					className="grid grid-cols-1 gap-2"
					style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}
				>
					{cells.slice(0, N).map((cell, i) => (
						<SortableItem key={cell.id} id={cell.id}>
							<Cell i={i} id={cell.id} />
						</SortableItem>
					))}
				</div>
			</SortableContext>
		</DndContext>
	);
}
