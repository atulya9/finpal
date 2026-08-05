import {
  createContext,
  useContext,
  useEffect,
  type ReactNode,
} from 'react'
import {
  useForm,
  type DefaultValues,
  type FieldValues,
  type UseFormReturn,
} from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import type { z } from 'zod'

export type ToolFormProviderProps<T extends FieldValues> = {
  initialValues?: T
  onChange: (values: T) => void
  children: ReactNode
}

/**
 * Build a typed FormProvider + hook for a tool form.
 * Uses Safari-safe form layout (`min-w-0`) and watch → safeParse → onChange.
 */
export function createToolFormProvider<T extends FieldValues>(options: {
  schema: z.ZodType<T>
  defaults: T
  missingContextMessage: string
}) {
  const { schema, defaults, missingContextMessage } = options
  const FormContext = createContext<UseFormReturn<T> | null>(null)

  function useToolForm(): UseFormReturn<T> {
    const ctx = useContext(FormContext)
    if (!ctx) throw new Error(missingContextMessage)
    return ctx
  }

  function ToolFormProvider({
    initialValues = defaults,
    onChange,
    children,
  }: ToolFormProviderProps<T>) {
    const form = useForm<T>({
      // Zod 4 + RHF resolver typing is loose across versions
      resolver: zodResolver(schema as never),
      defaultValues: initialValues as DefaultValues<T>,
      mode: 'onChange',
    })

    const { watch } = form

    useEffect(() => {
      const sub = watch((next) => {
        const parsed = schema.safeParse(next)
        if (parsed.success) onChange(parsed.data)
      })
      return () => sub.unsubscribe()
    }, [watch, onChange])

    return (
      <FormContext.Provider value={form}>
        <form onSubmit={(e) => e.preventDefault()} noValidate className="min-w-0">
          {children}
        </form>
      </FormContext.Provider>
    )
  }

  return { ToolFormProvider, useToolForm, FormContext }
}
