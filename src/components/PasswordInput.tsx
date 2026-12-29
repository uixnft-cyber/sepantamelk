import { useEffect, useId, useState, type ComponentPropsWithoutRef } from 'react';
import { Eye, EyeOff } from 'lucide-react';

type PasswordInputProps = Omit<ComponentPropsWithoutRef<'input'>, 'type'>;

/** Reveal only the value already entered in this field. Never persist it. */
export function PasswordInput({ id, style, value, ...props }: PasswordInputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (value === '') setVisible(false);
  }, [value]);

  return (
    <div className="relative">
      <input
        {...props}
        id={inputId}
        type={visible ? 'text' : 'password'}
        value={value}
        spellCheck={false}
        autoCapitalize="none"
        style={{ ...style, paddingInlineEnd: '3rem' }}
      />
      <button
        type="button"
        aria-controls={inputId}
        aria-label={visible ? 'مخفی کردن رمز عبور' : 'نمایش رمز عبور'}
        title={visible ? 'مخفی کردن رمز عبور' : 'نمایش رمز عبور'}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => setVisible((previous) => !previous)}
        className="absolute inset-y-0 end-0 flex w-12 items-center justify-center rounded-lg text-[#454545] hover:text-[#007E7A] focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-[#009F9B] cursor-pointer"
      >
        {visible ? <EyeOff aria-hidden="true" className="h-5 w-5" /> : <Eye aria-hidden="true" className="h-5 w-5" />}
      </button>
    </div>
  );
}
