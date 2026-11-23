import * as RadixAccordion from "@radix-ui/react-accordion";
import type {
  WeaverseComponentProps,
  WeaverseComponentSchema,
} from "@weaverse/hydrogen/react-router";
import { useAnimation } from "~/hooks/use-animation";

interface AccordionGroupProps extends WeaverseComponentProps {
  allowMultiple: boolean;
  gap?: number;
  ref?: React.Ref<HTMLDivElement>;
}

const AccordionGroup = (props: AccordionGroupProps) => {
  const { ref, children, gap, ...rest } = props;
  const [scope] = useAnimation(ref);

  return (
    <div ref={scope} {...rest}>
      <RadixAccordion.Root
        type="multiple"
        className="accordion--items grid w-full"
        style={{ gap: `${gap}px` }}
      >
        {children}
      </RadixAccordion.Root>
    </div>
  );
};

export default AccordionGroup;

export const schema: WeaverseComponentSchema = {
  type: "accordion--items",
  title: "Accordion items",
  settings: [
    {
      group: "Accordion settings",
      inputs: [
        {
          type: "range",
          name: "gap",
          label: "Content spacing",
          configs: {
            min: 0,
            max: 60,
            step: 4,
            unit: "px",
          },
          defaultValue: 16,
        },
      ],
    },
  ],
  childTypes: ["accordion--item"],
  presets: {
    children: [
      { type: "accordion--item" },
      { type: "accordion--item" },
      { type: "accordion--item" },
      { type: "accordion--item" },
    ],
  },
};
