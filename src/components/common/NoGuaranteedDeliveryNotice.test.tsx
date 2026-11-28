import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../../App';

describe('NoGuaranteedDeliveryNotice (Req 13.10)', () => {
  it.each(['/settings', '/about', '/safety-center'])('is shown on %s', async (path) => {
    render(
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>,
    );
    const notice = await screen.findByTestId('no-guaranteed-delivery-notice');
    expect(notice).toHaveTextContent(/cannot be delivered/i);
    expect(notice).toHaveTextContent(/GPS may work without internet but is not guaranteed/i);
  });
});
