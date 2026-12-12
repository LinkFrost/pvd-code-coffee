"use client";

import { useId } from "react";

import { Label } from "~/components/ui/label";
import { RadioGroup, RadioGroupItem } from "~/components/ui/radio-group";

export type RepoSource = "github" | "other";

type RepositorySourceRadioGroupProps = {
  value: RepoSource;
  onChange: (value: RepoSource) => void;
};

export function RepositorySourceRadioGroup({
  value,
  onChange,
}: RepositorySourceRadioGroupProps) {
  const id = useId();
  const githubId = `${id}-github`;
  const otherId = `${id}-other`;

  return (
    <div className="grid gap-2">
      <Label>Repository source</Label>

      <RadioGroup
        value={value}
        onValueChange={(next) => onChange(next as RepoSource)}
        className="flex flex-col gap-2 sm:flex-row sm:gap-6"
      >
        <div className="flex items-center gap-2">
          <RadioGroupItem value="github" id={githubId} />

          <Label htmlFor={githubId} className="font-normal">
            GitHub
          </Label>
        </div>

        <div className="flex items-center gap-2">
          <RadioGroupItem value="other" id={otherId} />

          <Label htmlFor={otherId} className="font-normal">
            Other Source
          </Label>
        </div>
      </RadioGroup>
    </div>
  );
}
