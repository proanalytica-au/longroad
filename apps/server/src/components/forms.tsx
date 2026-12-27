'use client';

import { startTransition, useActionState, useState, type FormEvent, type ReactNode } from 'react';
import { saveRecord, type FormState } from '@/app/(admin)/actions';
import type { Field } from '@/lib/resources';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export type FormField = Field & { choices?: [string, string][] };

function Status({ state }: { state: FormState }) {
  if (state.error) return <p className="error" role="alert">{state.error}</p>;
  if (state.saved) return <p className="ok" role="status">Saved.</p>;
  return null;
}

/** React resets a form after its action runs; submitting by hand keeps what was typed. */
function keepValues(action: (form: FormData) => void) {
  return (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    startTransition(() => action(form));
  };
}

export function RecordForm(props: { resource: string; id: number | null; fields: FormField[]; values: Record<string, any>; timezone: string }) {
  const [state, action, pending] = useActionState(
    (_: FormState, form: FormData) => saveRecord(props.resource, props.id, form),
    {},
  );
  const [values, setValues] = useState(props.values);
  const set = (name: string, value: unknown) => setValues((v) => ({ ...v, [name]: value }));

  return (
    <form onSubmit={keepValues(action)} className="record">
      {props.fields.map((field) => {
        if (field.showIf && !field.showIf[1].includes(String(values[field.showIf[0]] ?? ''))) return null;
        const value = values[field.name];
        const common = { id: field.name, name: field.name, 'aria-invalid': state.field === field.name || undefined };
        const text = (v: unknown) => (v == null ? '' : Array.isArray(v) ? v.join(', ') : typeof v === 'object' ? JSON.stringify(v) : String(v));
        let input: ReactNode;
        if (field.type === 'boolean') {
          input = <input type="checkbox" {...common} defaultChecked={!!value} />;
        } else if (field.type === 'select' || field.type === 'ref') {
          const choices = field.choices ?? field.options ?? [];
          input = (
            <select {...common} value={text(value)} onChange={(e) => set(field.name, e.target.value)} required={field.required}>
              {field.type === 'ref' && <option value="">Choose…</option>}
              {choices.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
            </select>
          );
        } else if (field.type === 'days') {
          input = (
            <span className="checks">
              {DAYS.map((day, i) => (
                <label key={day}>
                  <input type="checkbox" name={field.name} value={i} defaultChecked={Array.isArray(value) && value.includes(i)} /> {day}
                </label>
              ))}
            </span>
          );
        } else if (field.type === 'textarea' || field.type === 'json') {
          input = <textarea {...common} rows={field.name === 'html' ? 10 : 3} defaultValue={text(value)} spellCheck={field.type !== 'json' && field.name !== 'html'} />;
        } else if (field.type === 'image') {
          input = (
            <span className="image-input">
              <input {...common} type="text" placeholder="https://… or upload" defaultValue={text(value)} />
              <input type="file" name={`${field.name}:file`} accept="image/png,image/jpeg,image/gif,image/webp" aria-label={`Upload ${field.label}`} />
            </span>
          );
        } else {
          const type = field.type === 'number' ? 'number' : field.type === 'datetime' ? 'datetime-local' : 'text';
          input = <input {...common} type={type} step={field.type === 'number' ? 'any' : undefined} defaultValue={text(value)} required={field.required} />;
        }
        const help = field.type === 'datetime' ? `${field.help ?? ''} Time zone: ${props.timezone}.`.trim() : field.help;
        return (
          <div className="field" key={field.name}>
            <label htmlFor={field.name}>{field.label}{field.required && ' *'}</label>
            <div>
              {input}
              {help && <small>{help}</small>}
            </div>
          </div>
        );
      })}
      <Status state={state} />
      <button type="submit" disabled={pending}>{pending ? 'Saving…' : props.id === null ? 'Create' : 'Save'}</button>
    </form>
  );
}

/** A plain form around a server action that reports errors and any new secret. */
export function ActionForm(props: { action: (state: FormState, form: FormData) => Promise<FormState>; submit: string; children: ReactNode }) {
  const [state, action, pending] = useActionState(props.action, {});
  return (
    <form action={action}>
      {props.children}
      <Status state={state} />
      {state.token && <p className="secret">Copy this token now; it is not shown again: <code>{state.token}</code></p>}
      <button type="submit" disabled={pending}>{props.submit}</button>
    </form>
  );
}

export function ConfirmButton(props: { action: () => Promise<void>; message: string; children: ReactNode; className?: string }) {
  return (
    <form action={props.action} onSubmit={(e) => { if (!window.confirm(props.message)) e.preventDefault(); }} className="inline">
      <button type="submit" className={props.className ?? 'danger'}>{props.children}</button>
    </form>
  );
}
