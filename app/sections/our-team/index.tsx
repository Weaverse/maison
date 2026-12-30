import { gql, type StorefrontApi } from "@shopify/hydrogen";
import {
  type WeaverseComponentLoaderArgs,
  createSchema,
  type WeaverseMetaObject,
} from "@weaverse/hydrogen/react-router";
import { backgroundInputs } from "~/components/background-image";
import { layoutInputs, Section, type SectionProps } from "~/components/section";

import { CACHE_DEFAULT } from "~/utils/cache";
import { unwrapStorefront } from "~/utils/storefront";
type OurTeamData = {
  metaobject: WeaverseMetaObject;
  membersCount: number;
};

interface OurTeamProps
  extends SectionProps<Awaited<ReturnType<typeof loader>>>, OurTeamData {
  ref?: React.Ref<HTMLDivElement>;
}

function OurTeam(props: OurTeamProps) {
  const { loaderData, metaobject, membersCount, children, ref, ...rest } =
    props;
  return (
    <Section ref={ref} {...rest}>
      {children}
    </Section>
  );
}

export const loader = async (
  args: WeaverseComponentLoaderArgs<OurTeamData>,
) => {
  const { weaverse, data } = args;
  const { storefront } = weaverse;
  const { metaobject, membersCount } = data;
  if (metaobject) {
    return await storefront
      .graphql(OUR_TEAM_QUERY, {
        variables: {
          type: metaobject.handle,
          first: membersCount,
        },
        cache: CACHE_DEFAULT,
      })
      .then(unwrapStorefront);
  }
  return null;
};

const OUR_TEAM_QUERY = gql(`
  query OurTeam ($type: String!, $first: Int) {
    metaobjects(type: $type, first: $first) {
      nodes {
        fields {
          key
          type
          value
          reference {
            ... on MediaImage {
              alt
              image {
                altText
                url
                width
                height
              }
            }
          }
        }
        handle
        id
        type
      }
    }
  }
`);

export const schema = createSchema({
  type: "our-team",
  title: "Our team",
  previewImage:
    "https://cdn.shopify.com/s/files/1/0762/8642/7358/files/maison-our-team.v1.webp?v=1798428497",
  childTypes: ["heading", "paragraph", "our-team-members"],
  settings: [
    {
      group: "Data source",
      inputs: [
        {
          type: "metaobject",
          name: "metaobject",
          label: "Select metaobject definition",
          helpText:
            'See how to set up a metaobject definition for this section <a href="https://weaverse.io/docs" target="_blank">here</a>.',
        },
        {
          label: "Members count",
          name: "membersCount",
          type: "range",
          configs: {
            min: 2,
            max: 12,
            step: 1,
          },
          defaultValue: 4,
        },
      ],
    },
    {
      group: "Layout",
      inputs: layoutInputs.filter((inp) => inp.name !== "borderRadius"),
    },
    {
      group: "Background",
      inputs: backgroundInputs.filter((inp) => inp.name === "backgroundColor"),
    },
  ],
  presets: {
    children: [
      { type: "heading", content: "Meet our team" },
      {
        type: "paragraph",
        content:
          "Introduce the people behind your store. Pick a metaobject definition to pull in real team members.",
      },
      {
        type: "our-team-members",
      },
    ],
  },
});

export default OurTeam;

// Result types of the documents above, as Hydrogen's `gql()` infers them.
export type OurTeamQuery = StorefrontApi.ResultOf<typeof OUR_TEAM_QUERY>;
