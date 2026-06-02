import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { GraphQLModule } from '@nestjs/graphql';
import { ApolloDriver, ApolloDriverConfig } from '@nestjs/apollo';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Entity, PrimaryGeneratedColumn, Column } from 'typeorm';
import { ObjectType, Field, ID, InputType } from '@nestjs/graphql';
import { FilterableField, IDField } from '@ptc-org/nestjs-query-graphql';
import { NestjsQueryGraphQLModule } from '@ptc-org/nestjs-query-graphql';
import { NestjsQueryTypeOrmModule } from '@ptc-org/nestjs-query-typeorm';

@Entity()
export class TodoEntity {
  @PrimaryGeneratedColumn()
  id!: number;
  @Column()
  title!: string;
  @Column({ default: false })
  completed!: boolean;
}

@ObjectType('Todo')
export class TodoDTO {
  @IDField(() => ID)
  id!: number;
  @FilterableField()
  title!: string;
  @FilterableField()
  completed!: boolean;
}

@InputType('TodoInput')
export class CreateTodoDTO {
  @Field()
  title!: string;
  @Field({ defaultValue: false })
  completed!: boolean;
}

@Module({
  imports: [
    NestjsQueryGraphQLModule.forFeature({
      imports: [NestjsQueryTypeOrmModule.forFeature([TodoEntity])],
      resolvers: [
        {
          DTOClass: TodoDTO,
          CreateDTOClass: CreateTodoDTO,
          EntityClass: TodoEntity,
          enableSubscriptions: true,
        },
      ],
    }),
  ],
})
export class TodoModule {}

@Module({
  imports: [
    TypeOrmModule.forRoot({
      type: 'sqljs',
      autoSave: false,
      autoLoadEntities: true,
      synchronize: true,
    }),
    GraphQLModule.forRoot<ApolloDriverConfig>({
      driver: ApolloDriver,
      autoSchemaFile: true,
      subscriptions: { 'graphql-ws': true },
    }),
    TodoModule,
  ],
})
export class AppModule {}
