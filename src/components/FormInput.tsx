import React from "react";

export type FormInputProps = React.InputHTMLAttributes<HTMLInputElement> & {
  error?: boolean;
  hint?: string | null;
  wrapperClassName?: string;
};

const baseInputClasses =
  "h-10 w-full rounded-[12px] border border-ios-gray-300 bg-white/80 px-3 py-2 text-[15px] font-medium text-ios-gray-900 shadow-ios-sm backdrop-blur-xl transition-all placeholder:font-normal placeholder:text-ios-gray-500 dark:border-[#38383d] dark:bg-[#1c1c1e]/80 dark:text-white dark:placeholder:text-ios-gray-400 ios-focus-ring";

const FormInput = React.forwardRef<HTMLInputElement, FormInputProps>(
  ({ className = "", error = false, hint = null, wrapperClassName = "", ...props }, ref) => {
    const classes = `${baseInputClasses} ${className} ${error ? "ios-field-error" : ""}`.trim();

    return (
      <div className={wrapperClassName}>
        <input ref={ref} className={classes} {...props} />
        {error && hint && <div className="ios-field-hint">{hint}</div>}
      </div>
    );
  },
);

FormInput.displayName = "FormInput";

export default FormInput;
