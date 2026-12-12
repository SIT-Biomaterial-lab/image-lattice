import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { useIsMobile } from "@/hooks/use-mobile";

describe("useIsMobile", () => {
	const originalWidth = window.innerWidth;
	const originalMatchMedia = window.matchMedia;

	const mockMatchMedia = () => {
		const listeners = new Set<() => void>();
		const mql = {
			addEventListener: vi.fn((_: string, cb: () => void) => listeners.add(cb)),
			removeEventListener: vi.fn((_: string, cb: () => void) =>
				listeners.delete(cb),
			),
		};
		window.matchMedia = vi.fn(() => mql) as unknown as typeof window.matchMedia;
		return {
			mql,
			fire: () => {
				for (const cb of listeners) cb();
			},
			listeners,
		};
	};
	const setWidth = (w: number) =>
		Object.defineProperty(window, "innerWidth", {
			configurable: true,
			writable: true,
			value: w,
		});

	afterEach(() => {
		setWidth(originalWidth);
		window.matchMedia = originalMatchMedia;
	});

	test("幅が 768px 未満ならモバイル扱い", () => {
		mockMatchMedia();
		setWidth(767);
		const { result } = renderHook(() => useIsMobile());
		expect(result.current).toBe(true);
		expect(window.matchMedia).toHaveBeenCalledWith("(max-width: 767px)");
	});

	test("幅が 768px 以上ならモバイル扱いにしない", () => {
		mockMatchMedia();
		setWidth(768);
		const { result } = renderHook(() => useIsMobile());
		expect(result.current).toBe(false);
	});

	test("画面幅が変わると追従し、アンマウントで監視をやめる", () => {
		const { fire, listeners } = mockMatchMedia();
		setWidth(1024);
		const { result, unmount } = renderHook(() => useIsMobile());
		expect(result.current).toBe(false);
		act(() => {
			setWidth(500);
			fire();
		});
		expect(result.current).toBe(true);
		unmount();
		expect(listeners.size).toBe(0);
	});
});
