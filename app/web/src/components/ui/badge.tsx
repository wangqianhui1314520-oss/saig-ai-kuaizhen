/* shadcn/ui 风格 Badge（MIT），扩展 success/warning/info */
import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap',
  {
    variants: {
      variant: {
        default: 'border-transparent bg-primary text-primary-foreground',
        secondary: 'border-transparent bg-secondary text-secondary-foreground',
        outline: 'text-foreground',
        success: 'border-[#cbe5db] bg-teal-soft text-[#145e51]',
        warning: 'border-[#f0cc95] bg-amber-soft text-accent-foreground',
        info: 'border-[#c9d8ea] bg-blue-soft text-navy',
        danger: 'border-[#ecc8c1] bg-red-soft text-red'
      }
    },
    defaultVariants: { variant: 'default' }
  }
);

function Badge({ className, variant, ...props }: React.ComponentProps<'span'> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
export { Badge, badgeVariants };