// Fixed-capacity object pool with a dense "alive" prefix: items[0..count) are alive. Objects are
// preallocated once; acquire() and release() never allocate (release swaps the last alive item in).

export class Pool<T> {
    readonly items: T[];
    count = 0;

    constructor(
        readonly capacity: number,
        factory: () => T,
    ) {
        this.items = new Array<T>(capacity);
        for (let i = 0; i < capacity; i++) this.items[i] = factory();
    }

    get full(): boolean {
        return this.count >= this.capacity;
    }

    /** Next free object (caller initialises every field), or null when full. */
    acquire(): T | null {
        if (this.count >= this.capacity) return null;
        return this.items[this.count++];
    }

    /** Release the alive item at index i (swap-remove: the last alive item moves to i). */
    release(i: number): void {
        const last = --this.count;
        if (i !== last) {
            const tmp = this.items[i];
            this.items[i] = this.items[last];
            this.items[last] = tmp;
        }
    }

    clear(): void {
        this.count = 0;
    }
}
