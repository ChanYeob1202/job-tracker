"use client"
import Link from "next/link"

type AuthFormErrors = {
  email?: string;
  userName?: string;
  password?: string;
  confirmPassword?: string;
  jobTitle?: string;
}

// One entry per input. `show` lets sign-in and sign-up share this list —
// sign-in just filters the sign-up-only fields out.
type AuthField = {
  name: keyof AuthFormErrors;
  label: string;
  type: string;
  value?: string;
  title?: string;
  autoComplete?: string;
  required?: boolean;
  show: boolean;
}

type AuthFormProps = {
  email: string;
  showUsername: boolean;
  userName?: string;
  password: string;
  jobTitle?: string;
  onSubmit: (e: React.SubmitEvent<HTMLFormElement>) => Promise<void>
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  emailTitle: string;
  passwordTitle: string;
  showConfirmPassword?: boolean;
  confirmPassword?: string;
  buttonText: string;
  buttonDisabled:  boolean;
  link: string;
  linkText: string;
  errors?: AuthFormErrors;
  serverError?: string;
}

function AuthForm({ email,showUsername, userName, password, emailTitle, passwordTitle, jobTitle,  showConfirmPassword, confirmPassword, onSubmit, onChange, buttonText, buttonDisabled,  link, linkText, errors, serverError }: AuthFormProps) {
  const labelClass = "mb-1 text-sm font-medium text-gray-700 dark:text-gray-300";
  // Field errors sit just under their input; -mt-4 pulls them up against the input's mb-4 gap.
  const fieldErrorClass = "-mt-3 mb-3 text-sm text-red-600 dark:text-red-400";
  const inputClass =
    "mb-4 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-gray-900 dark:text-gray-100 " +
    "placeholder-gray-400 outline-none transition focus:border-brand-500 " +
    "focus:ring-2 focus:ring-brand-200";

  // showUsername is true only on the sign-up page, so it cleanly distinguishes the two modes.
  const heading = showUsername ? "Create your account" : "Welcome back";
  const subheading = showUsername
    ? "Start tracking your applications in minutes."
    : "Sign in to pick up where you left off.";  

  const fields: AuthField[] = [
    {
      name: "email",
      label: "Email", 
      type: "email",
      value: email,
      title: emailTitle,
      required: true,
      show: true,
    },
    {  
      name: "userName",
      label: "User Name",
      type: "text",
      value: userName,
      title: "userName",
      required: true,
      show: showUsername,
    },
    {
      name: "jobTitle",
      label: "Job Title",
      type: "text",
      value: jobTitle,
      title: "The kind of role you want to see on your search page",
      required: true,
      show: showUsername,
    },
    {
      name: "password",
      label: "Password",
      type: "password",
      value: password,
      title: passwordTitle,
      autoComplete: "new-password",
      show: true,
    },
    {
      name: "confirmPassword",
      label: "Confirm Password",
      type: "password",
      value: confirmPassword,
      title: "Confirm password",
      autoComplete: "new-password",
      required: true,
      show: Boolean(showConfirmPassword),
    },
  ];

  return (
    <div className="relative isolate mx-auto mt-16 flex w-full max-w-sm flex-col overflow-hidden rounded-2xl border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-900 p-8 shadow-xl shadow-brand-500/5 dark:shadow-black/20">
      {/* Solid brand accent line across the top of the card */}
      <div
        aria-hidden
        className="absolute inset-x-0 top-0 h-1 bg-brand-600"
      />

      <div className="mb-6 text-center">
        <h1 className="text-2xl font-bold tracking-tight text-gray-900 dark:text-gray-100">
          {heading}
        </h1>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{subheading}</p>
      </div>

      <form className="flex flex-col" onSubmit={onSubmit}>
        {fields.filter((field) => field.show).map((field) => (
          <div key={field.name} className="flex flex-col">
            <label htmlFor={field.name} className={labelClass}>{field.label}</label>
            <input
              id={field.name}
              type={field.type}
              name={field.name}
              value={field.value ?? ""}
              onChange={onChange}
              title={field.title}
              autoComplete={field.autoComplete}
              required={field.required}
              className={inputClass}
            />
            {errors?.[field.name] &&
              <p role="alert" className={fieldErrorClass}>{errors[field.name]}</p>
            }
          </div>
        ))}

        {serverError &&
          <p role="alert" className="mb-2 text-sm text-red-600 dark:text-red-400">{serverError}</p>
        }

        <button
          type="submit"
          disabled = {buttonDisabled}
          className="mt-2 rounded-lg bg-brand-600 px-4 py-2 font-semibold text-white shadow-sm transition hover:cursor-pointer hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-brand-600"
        >
          {buttonText}
        </button>
      </form>
      <Link
        href={link}
        className="mt-6 text-center text-sm font-medium text-gray-500 dark:text-gray-400 transition hover:text-brand-600 dark:hover:text-brand-400 hover:cursor-pointer"
      >
        {linkText}
      </Link>
    </div>
  )
}

export default AuthForm
