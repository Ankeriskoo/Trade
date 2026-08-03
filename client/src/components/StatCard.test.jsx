import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import StatCard from './StatCard';

describe('StatCard', () => {
  it('renders label and value', () => {
    render(<StatCard label="Total P&L" value="$1,234" />);
    expect(screen.getByText('Total P&L')).toBeInTheDocument();
    expect(screen.getByText('$1,234')).toBeInTheDocument();
  });

  it('renders subtext when provided', () => {
    render(<StatCard label="Win Rate" value="65%" subtext="+5% vs last month" trend="up" />);
    expect(screen.getByText('+5% vs last month')).toBeInTheDocument();
  });

  it('renders icon when provided', () => {
    render(<StatCard label="Trades" value="42" icon={<span data-testid="icon">📈</span>} />);
    expect(screen.getByTestId('icon')).toBeInTheDocument();
  });

  it('applies color variant styles', () => {
    const { container } = render(<StatCard label="Losses" value="-100" color="red" />);
    expect(container.firstChild).toHaveClass('stat-red');
  });
});
