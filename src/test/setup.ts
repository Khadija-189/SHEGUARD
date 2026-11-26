import '@testing-library/jest-dom/vitest';
import { configure } from '@testing-library/react';

// Raise async util timeouts (waitFor/findBy*) so tests don't flake under load.
configure({ asyncUtilTimeout: 5000 });
