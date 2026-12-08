import type { WeaverseComponentProps } from "@weaverse/hydrogen/react-router";
import { createSchema } from "@weaverse/hydrogen/react-router";

interface CompanyStorySeparatorData {
  enableSeparator?: boolean;
  separatorThickness?: number;
  separatorColor?: string;
}

interface CompanyStorySeparatorProps
  extends WeaverseComponentProps, CompanyStorySeparatorData {
  ref?: React.Ref<HTMLDivElement>;
}

const CompanyStorySeparator = (props: CompanyStorySeparatorProps) => {
  const { ref, enableSeparator, separatorThickness, separatorColor, ...rest } =
    props;

  if (!enableSeparator) {
    return null;
  }

  return (
    <div
      ref={ref}
      {...rest}
      className="w-full"
      style={{
        height: `${separatorThickness}px`,
        backgroundColor: separatorColor,
      }}
    />
  );
};

export default CompanyStorySeparator;

export const schema = createSchema({
  type: "company-story--separator",
  title: "Separator",
  settings: [
    {
      group: "Separator",
      inputs: [
        {
          type: "switch",
          name: "enableSeparator",
          label: "Enable separator",
          defaultValue: true,
        },
        {
          type: "range",
          name: "separatorThickness",
          label: "Separator thickness",
          configs: {
            min: 1,
            max: 10,
            step: 1,
            unit: "px",
          },
          // The design draws this as a 1px Color/border/subtle rule.
          defaultValue: 1,
          condition: (data: CompanyStorySeparatorData) =>
            data.enableSeparator === true,
        },
        {
          type: "color",
          name: "separatorColor",
          label: "Separator color",
          defaultValue: "#DBD7D1",
          condition: (data: CompanyStorySeparatorData) =>
            data.enableSeparator === true,
        },
      ],
    },
  ],
});
