import type {Node} from 'estree';
import type {TSESTree} from '@typescript-eslint/types';

export type AstNode = Node | TSESTree.Node;

/**
Preserve matching nodes as-is, including the enum discriminants used by TS-ESTree.
*/
export type NodeOfType<Node extends {type: string}, Type extends string> = Node extends {type: Type} ? Node : Node & {type: Type};

type TypeArguments = {typeArguments?: TSESTree.TSTypeParameterInstantiation | undefined};

export type CallExpression = Extract<AstNode, {type: 'CallExpression'}> & TypeArguments;
export type NewExpression = Extract<AstNode, {type: 'NewExpression'}> & TypeArguments;
