import { FC } from 'react';
import clsx from 'clsx';

// The kind of content a post publishes (e.g. post or article), from the
// provider's postType hook.
export const PostTypePill: FC<{
  postType?: string;
  className?: string;
}> = ({ postType, className }) => {
  if (!postType) return null;

  return (
    <div
      className={clsx(
        'inline-flex items-center justify-center rounded-full h-[22px] px-[10px] text-[12px] font-bold uppercase tracking-wide leading-none cursor-default bg-newBgColor border border-newTableBorder text-newTextColor',
        className
      )}
    >
      {postType}
    </div>
  );
};
