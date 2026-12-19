/* shadcn/ui Badge（MIT），按本项目语义补了 success / warning / info / danger 四个状态色。 */
import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-full border border-transparent px-2 py-0.5 text-xs font-medium whitespace-nowrap transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 [&>svg]:pointer-events-none [&>svg]:size-3',
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground',
        secondary: 'bg-secondary text-secondary-foreground',
        outline: 'border-border text-foreground',
        ghost: 'text-foreground',
        success: 'border-noted-border bg-teal-soft text-noted-fg',
        warning: 'border-chip-border bg-amber-soft text-accent-foreground',
        info: 'border-imp-border bg-blue-soft text-navy',
        danger: 'border-danger-border bg-red-soft text-red'
      }
    },
    defaultVariants: { variant: 'default' }
  }
);

function Badge({
  className, variant = 'default', asChild = false, ...props
}: React.ComponentProps<'span'> & VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : 'span';
  return <Comp data-slot="badge" data-variant={variant} className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
