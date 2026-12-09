/** Вузол видимого дерева — рядок тексту. */
import { RenderElementProps } from "slate-react";
import { LineElement } from "./LineElement";

export const renderElement = (props: RenderElementProps) => <LineElement {...props} />;
