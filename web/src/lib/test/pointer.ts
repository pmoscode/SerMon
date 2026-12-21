/** Sends a pointer event at a share 0..1 of the element's width, in its vertical middle. */
export function pointer(el: Element, type: string, share: number): void {
	const box = el.getBoundingClientRect();
	el.dispatchEvent(
		new PointerEvent(type, {
			bubbles: true,
			button: 0,
			pointerId: 1,
			clientX: box.left + share * box.width,
			clientY: box.top + box.height / 2
		})
	);
}
