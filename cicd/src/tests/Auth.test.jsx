
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import SignIn from '../SignIn';
import SignUp from '../SignUp';

function renderPage(Page) {
  return render(
    <MemoryRouter>
      <Page />
    </MemoryRouter>
  );
}

function fillForm(signup = false) {
  if (signup) {
    fireEvent.change(screen.getByLabelText(/full name/i), {
      target: { value: 'Test User' },
    });
  }

fireEvent.change(screen.getByLabelText(/^email$/i), {
    target: { value: 'test@example.com' },
  });

  fireEvent.change(screen.getByLabelText(/^password/i), {
    target: { value: 'Test123456' },
  });
}

describe.each([
  ['SignIn', SignIn, 'Sign in', false],
  ['SignUp', SignUp, 'Sign up', true],
])('%s authentication', (name, Page, button, signup) => {
  it('renders the authentication form', () => {
    renderPage(Page);

    expect(
      screen.getByRole('button', { name: button, exact: true })
    ).toBeInTheDocument();
  });

  it('rejects empty inputs', async () => {
    renderPage(Page);

    fireEvent.click(
      screen.getByRole('button', { name: button, exact: true })
    );

    expect(
      await screen.findByText('Please enter a valid email address.')
    ).toBeInTheDocument();

    expect(
      screen.getByText('Password must be at least 6 characters long.')
    ).toBeInTheDocument();

    if (signup) {
      expect(
        screen.getByText('Please enter your full name.')
      ).toBeInTheDocument();
    }
  });

  it('handles successful authentication', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        token: 'test-token',
        user: { id: 1, email: 'test@example.com' },
      }),
    });

    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(window, 'alert').mockImplementation(() => {});

    renderPage(Page);
    fillForm(signup);

    fireEvent.click(
      screen.getByRole('button', { name: button, exact: true })
    );

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining(
          signup ? '/auth/signup' : '/auth/login'
        ),
        expect.objectContaining({ method: 'POST' })
      );

      if (signup) {
        expect(window.alert).toHaveBeenCalledWith(
          'Account created successfully!'
        );
      } else {
        expect(localStorage.getItem('token')).toBe('test-token');
      }
    });
  });

  it('handles API rejection', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ error: 'Authentication failed' }),
    }));

    renderPage(Page);
    fillForm(signup);

    fireEvent.click(
      screen.getByRole('button', { name: button, exact: true })
    );

    expect(
      await screen.findByText('Authentication failed')
    ).toBeInTheDocument();
  });

  it('handles network errors', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(
      new Error('Network error')
    ));

    vi.spyOn(console, 'error').mockImplementation(() => {});

    renderPage(Page);
    fillForm(signup);

    fireEvent.click(
      screen.getByRole('button', { name: button, exact: true })
    );

    expect(
      await screen.findByText('Something went wrong. Please try again.')
    ).toBeInTheDocument();
  });
});
