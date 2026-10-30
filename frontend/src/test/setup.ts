import '@testing-library/jest-dom/vitest';
import { vi } from 'vitest';

// jsdom doesn't implement object-URL methods, which the session flow uses for
// local audio playback (issue #51). Provide test doubles for the whole suite.
Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    writable: true,
    value: vi.fn(() => 'blob:mock-url') as unknown as typeof URL.createObjectURL,
});
Object.defineProperty(URL, 'revokeObjectURL', {
    configurable: true,
    writable: true,
    value: vi.fn() as unknown as typeof URL.revokeObjectURL,
});