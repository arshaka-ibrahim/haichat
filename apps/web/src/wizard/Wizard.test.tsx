import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Wizard } from './Wizard';

describe('Wizard', () => {
  it('mulai dari langkah sambutan', () => {
    render(<Wizard />);
    expect(screen.getByRole('heading', { name: 'Selamat datang' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /kembali/i })).toBeDisabled();
  });

  it('pindah ke langkah akun pemilik setelah menekan Mulai', async () => {
    render(<Wizard />);
    fireEvent.click(screen.getByRole('button', { name: /mulai/i }));
    expect(await screen.findByRole('heading', { name: 'Akun pemilik' })).toBeInTheDocument();
    expect(screen.getByText('Langkah 2 dari 6')).toBeInTheDocument();
  });
});
