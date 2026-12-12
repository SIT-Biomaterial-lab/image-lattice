import { createEvent, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { toast } from "sonner";
import { beforeEach, describe, expect, test, vi } from "vitest";
import NumericInput from "@/components/NumericInput";

vi.mock("sonner", () => ({
	toast: { error: vi.fn(), warning: vi.fn() },
}));

type Props = Partial<React.ComponentProps<typeof NumericInput>> & {
	initial?: number;
};

const setup = ({ initial = 5, ...props }: Props = {}) => {
	const onChange = vi.fn();
	const Wrapper = () => {
		const [value, setValue] = useState(initial);
		return (
			<NumericInput
				outerState={value}
				setOuterState={(v) => {
					onChange(v);
					setValue(v);
				}}
				disabled={false}
				{...props}
			/>
		);
	};
	const utils = render(<Wrapper />);
	const input = screen.getByRole("spinbutton") as HTMLInputElement;
	const type = (v: string) => fireEvent.change(input, { target: { value: v } });
	const commit = (v: string) => {
		type(v);
		fireEvent.blur(input);
	};
	return { input, onChange, type, commit, ...utils };
};

beforeEach(() => {
	vi.clearAllMocks();
});

describe("NumericInput", () => {
	test("外側の値を表示する", () => {
		const { input } = setup({ initial: 42 });
		expect(input.value).toBe("42");
	});

	test("入力中は確定せず、フォーカスが外れたときに確定する", () => {
		const { input, onChange, type } = setup();
		type("12");
		expect(onChange).not.toHaveBeenCalled();
		fireEvent.blur(input);
		expect(onChange).toHaveBeenCalledWith(12);
	});

	test("小数モードでは小数をそのまま確定する", () => {
		const { onChange, commit } = setup();
		commit("1.5");
		expect(onChange).toHaveBeenCalledWith(1.5);
	});

	test("空欄で確定すると既定値に戻し、エラーを出す", () => {
		const { input, onChange, commit } = setup({ defaultValue: 7 });
		commit("");
		expect(onChange).toHaveBeenCalledWith(7);
		expect(input.value).toBe("7");
		expect(toast.error).toHaveBeenCalledWith("有効な数値を入力してください");
	});

	test("既定値を省略すると 0 に戻す", () => {
		const { onChange, commit } = setup();
		commit("");
		expect(onChange).toHaveBeenCalledWith(0);
	});

	test("min を下回る値は min に丸めてエラーを出す", () => {
		const { input, onChange, commit } = setup({ min: 1, max: 10 });
		commit("0");
		expect(onChange).toHaveBeenCalledWith(1);
		expect(input.value).toBe("1");
		expect(toast.error).toHaveBeenCalledWith("値は 1 以上である必要があります");
	});

	test("max を上回る値は max に丸めてエラーを出す", () => {
		const { input, onChange, commit } = setup({ min: 1, max: 10 });
		commit("11");
		expect(onChange).toHaveBeenCalledWith(10);
		expect(input.value).toBe("10");
		expect(toast.error).toHaveBeenCalledWith(
			"値は 10 以下である必要があります",
		);
	});

	test("範囲の境界値はそのまま通す", () => {
		const { onChange, commit } = setup({ min: 1, max: 10 });
		commit("1");
		commit("10");
		expect(onChange.mock.calls).toEqual([[1], [10]]);
		expect(toast.error).not.toHaveBeenCalled();
	});

	test("rejectNegative では負の数を既定値に戻す", () => {
		const { onChange, commit } = setup({
			rejectNegative: true,
			defaultValue: 3,
		});
		commit("-2");
		expect(onChange).toHaveBeenCalledWith(3);
		expect(toast.error).toHaveBeenCalledWith("負の数は入力できません");
	});

	test("rejectNegative でなければ負の数を通す", () => {
		const { onChange, commit } = setup();
		commit("-2.5");
		expect(onChange).toHaveBeenCalledWith(-2.5);
	});

	test("Enter で確定する", () => {
		const { input, onChange, type } = setup();
		type("9");
		input.focus();
		fireEvent.keyDown(input, { code: "Enter" });
		expect(onChange).toHaveBeenCalledWith(9);
	});

	test("disabled を input に渡す", () => {
		const { input } = setup({ disabled: true });
		expect(input).toBeDisabled();
	});

	test("resetFlag が変わると、未確定の入力を捨てて外側の値に戻す", () => {
		const Wrapper = () => {
			const [flag, setFlag] = useState(0);
			return (
				<>
					<NumericInput
						outerState={5}
						setOuterState={() => {}}
						disabled={false}
						resetFlag={flag}
					/>
					<button type="button" onClick={() => setFlag((f) => f + 1)}>
						reset
					</button>
				</>
			);
		};
		render(<Wrapper />);
		const input = screen.getByRole("spinbutton") as HTMLInputElement;
		fireEvent.change(input, { target: { value: "99" } });
		expect(input.value).toBe("99");
		fireEvent.click(screen.getByText("reset"));
		expect(input.value).toBe("5");
	});
});

describe("NumericInput (整数モード)", () => {
	test("step と inputMode を整数用にする", () => {
		const { input } = setup({ integer: true });
		expect(input.step).toBe("1");
		expect(input.inputMode).toBe("numeric");
	});

	test("小数モードでは inputMode が decimal", () => {
		const { input } = setup();
		expect(input.inputMode).toBe("decimal");
	});

	test("小数の入力は受け付けない", () => {
		const { input, type } = setup({ integer: true, initial: 5 });
		type("1.5");
		expect(input.value).toBe("5");
	});

	test("整数の入力は受け付ける", () => {
		const { onChange, commit } = setup({ integer: true });
		commit("8");
		expect(onChange).toHaveBeenCalledWith(8);
	});

	test("rejectNegative ではマイナスの入力を受け付けない", () => {
		const { input, type } = setup({
			integer: true,
			rejectNegative: true,
			initial: 5,
		});
		type("-3");
		expect(input.value).toBe("5");
	});

	test("rejectNegative でなければ負の整数を受け付ける", () => {
		const { onChange, commit } = setup({ integer: true });
		commit("-3");
		expect(onChange).toHaveBeenCalledWith(-3);
	});

	test.each(["Period", "NumpadDecimal", "Comma", "KeyE"])(
		"%s キーを無効にする",
		(code) => {
			const { input } = setup({ integer: true });
			const ev = createEvent.keyDown(input, { code });
			fireEvent(input, ev);
			expect(ev.defaultPrevented).toBe(true);
		},
	);

	test.each(["Minus", "NumpadSubtract"])(
		"rejectNegative では %s キーを無効にする",
		(code) => {
			const { input } = setup({ integer: true, rejectNegative: true });
			const ev = createEvent.keyDown(input, { code });
			fireEvent(input, ev);
			expect(ev.defaultPrevented).toBe(true);
		},
	);

	test("負の数を許すならマイナスキーは有効", () => {
		const { input } = setup({ integer: true });
		const ev = createEvent.keyDown(input, { code: "Minus" });
		fireEvent(input, ev);
		expect(ev.defaultPrevented).toBe(false);
	});

	test("小数モードではピリオドキーは有効", () => {
		const { input } = setup();
		const ev = createEvent.keyDown(input, { code: "Period" });
		fireEvent(input, ev);
		expect(ev.defaultPrevented).toBe(false);
	});

	const paste = (input: HTMLElement, text: string) => {
		const ev = createEvent.paste(input, {
			clipboardData: { getData: () => text },
		});
		fireEvent(input, ev);
		return ev;
	};

	test("貼り付けた文字列から数字だけを取り出す", () => {
		const { input } = setup({ integer: true, rejectNegative: true });
		paste(input, "1,234px");
		expect(input.value).toBe("1234");
	});

	test("負の数を許すなら先頭のマイナスだけ残す", () => {
		const { input } = setup({ integer: true });
		paste(input, "-12-3");
		expect(input.value).toBe("-123");
	});

	test("数字を含まない貼り付けは無効にする", () => {
		const { input } = setup({ integer: true, initial: 5 });
		const ev = paste(input, "abc");
		expect(ev.defaultPrevented).toBe(true);
		expect(input.value).toBe("5");
	});

	test("小数モードでは貼り付けに手を加えない", () => {
		const { input } = setup({ initial: 5 });
		const ev = paste(input, "abc");
		expect(ev.defaultPrevented).toBe(false);
		expect(input.value).toBe("5");
	});
});
