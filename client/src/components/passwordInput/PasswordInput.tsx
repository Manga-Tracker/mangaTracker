import { useState, type ComponentProps } from "react";
import { authStyles as styles } from "../../styles/auth";
import { EyeIcon, EyeOffIcon } from "../icons/Icons";

// a password field with a show / hide toggle. React 19 passes `ref` as a
// normal prop, so it rides along with the rest. The box is the sign-in
// pages' unless a page passes its own className (Settings does), and then
// wrapClassName gives the wrapper the box's width, so the eye sits inside it
export default function PasswordInput({
  ref,
  className = styles.input,
  wrapClassName = "",
  ...props
}: ComponentProps<"input"> & { wrapClassName?: string }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className={`${styles.inputWrap} ${wrapClassName}`}>
      <input
        {...props}
        ref={ref}
        className={className}
        type={visible ? "text" : "password"}
      />
      <button
        type="button"
        className={styles.reveal}
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? "Hide password" : "Show password"}
      >
        {visible ? <EyeOffIcon /> : <EyeIcon />}
      </button>
    </div>
  );
}
